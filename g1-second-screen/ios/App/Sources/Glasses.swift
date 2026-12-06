import Combine
import CoreGraphics
import Foundation

/// TouchBar gestures (VM.md §6.7, `TOUCH_GESTURE`).
enum Gesture: UInt32, Sendable { case tap = 1, doubleTap, tripleTap, holdStart, holdEnd }

/// A picture for the glasses' binocular area: 8-bit luma, 0 = off (see-through) … 255 = brightest.
struct GrayFrame: Equatable, Sendable {
    var width: Int
    var height: Int
    var pixels: [UInt8]
    var dither = false  // photos: true; text and lines: false (crisper, smaller updates)
}

/// Every call into the ScouterKit core, on one serial queue, off the main thread (init and flush
/// block). Frames are taken newest first: one that arrives while the link is busy replaces the one
/// waiting, so the glasses never fall behind the source.
final class GlassesEngine: @unchecked Sendable {
    /// dx: the right eye's offset; both eyes see columns dx…639: a (640 - dx) x (480 - dy) area.
    let dx: Int, dy: Int
    var width: Int { 640 - dx }
    var height: Int { 480 - dy }
    /// (arm, trigger, value) for INPUT events: trigger 8 TOUCH (value: gesture), 3 TILT (value: pitch).
    var onInput: (@Sendable (Int, Int, UInt32) -> Void)?

    private let link = GlassesLink()
    private let queue = DispatchQueue(label: "g1.engine", qos: .userInitiated)
    private let lock = NSLock()
    private enum Job { case grey(GrayFrame), live(GrayFrame) }
    private var waiting: Job?         // lock
    private var busy = false          // lock
    private var running = false       // lock
    private var screen: OpaquePointer?  // queue: the bitmap on the arms (same address on both)
    private var visible = true          // queue
    private var last: GrayFrame?        // queue
    private var live: Live?             // queue: live video in progress
    private var lastLive: GrayFrame?    // queue
    private var lastBits: [UInt8] = []  // queue: the last live frame sent, 1 byte a pixel
    private var movedAt = Date.distantPast  // queue: the last live frame that changed more than a cursor blink
    private var sharpenPending = false  // queue
    private var sharpened: GrayFrame?   // queue: the live frame last redrawn in 16 levels
    /// Changes smaller than this (a blinking cursor, a typed letter) don't count as movement.
    static let movement = 400
    /// Live frames that stop changing are redrawn in 16 levels after this many seconds (nil: never).
    private var sharpenAfter: TimeInterval? = 1.0  // queue
    func setSharpen(after: TimeInterval?) { queue.async { self.sharpenAfter = after } }

    /// Live video (VM.md §3.7): a 1-bpp bitmap on the arms that the firmware's VIDEO decoder updates
    /// from compressed records, plus the decoder's state and a buffer for one record.
    private struct Live {
        let base: UInt32, bitmap: UInt32, state: UInt32, buf: UInt32, stride: Int
        let encoder: OpaquePointer
    }
    static let recordMax = 24_576

    init(dx: Int = 100, dy: Int = 9) { self.dx = dx; self.dy = dy }

    private var isRunning: Bool { lock.withLock { running } }

    func start(done: @escaping @Sendable (String?) -> Void) {
        queue.async {
            var error = [CChar](repeating: 0, count: 256)
            let e = skios_init([self.link.cLink], Int32(self.dx), Int32(self.dy), 30_000, 0, 0, &error, error.count)
            guard e == 0 else {
                let text = String(cString: error)
                return done(text.isEmpty ? "error \(e)" : text)
            }
            self.lock.withLock { self.running = true }
            if let last = self.last { self.draw(last) }
            for arm in 0..<2 { self.listen(arm) }
            done(nil)
        }
    }

    func stop() {
        lock.withLock { running = false }
        queue.async { if let l = self.live { sk_g1_video_encoder_free(l.encoder); self.live = nil } }
        // Let the event listeners leave sk_g1_next_event (500 ms timeout) before the core goes away.
        queue.asyncAfter(deadline: .now() + 0.6) { self.screen = nil; skios_deinit() }
    }

    func forgetGlasses() { stop(); link.forget() }

    /// 16 levels, only changed pixels sent: for text and still pictures.
    func show(_ frame: GrayFrame) { enqueue(.grey(frame)) }

    /// 1 bit per pixel through the firmware's video codec: 10 to 100 times fewer bytes than `show`,
    /// for screens that move. Pixels at or above `threshold` light up.
    func showLive(_ frame: GrayFrame) { enqueue(.live(frame)) }

    private func enqueue(_ job: Job) {
        let start: Bool = lock.withLock {
            waiting = job
            defer { busy = true }
            return !busy
        }
        if start { queue.async { self.drain() } }
    }

    /// Hidden: the display goes black (see-through) and the firmware switches the panels off; the
    /// picture stays in the arms' memory, so showing it again sends only a DRAW.
    func setVisible(_ on: Bool) {
        queue.async {
            guard on != self.visible else { return }
            self.visible = on
            guard self.isRunning else { return }
            if self.live != nil {  // video: blank while hidden; when shown, sync the video, then cover all in 16 levels
                if on, let f = self.lastLive { self.drawLive(f); self.draw(f, keepLive: true) } else { sk_clear(); sk_flush() }
                return
            }
            guard let screen = self.screen else { return }
            sk_clear()
            if on { sk_draw(screen, Int32(self.dx), 0) }
            sk_flush()
        }
    }

    func setBrightness(_ level: Int) {  // 0 … 42
        queue.async { guard self.isRunning else { return }; for arm in 0..<2 { _ = sk_g1_set_brightness(Int32(arm), Int32(level)) } }
    }

    /// TILT fires once the head pitch leaves [low, high] degrees.
    func watchPitch(low: Int, high: Int) {
        queue.async {
            guard self.isRunning else { return }
            for arm in Int32(0)..<2 {
                sk_g1_sys_write(arm, 0x24, UInt32(bitPattern: Int32(low)))   // PITCH_LO
                sk_g1_sys_write(arm, 0x25, UInt32(bitPattern: Int32(high)))  // PITCH_HI
            }
            sk_flush()
        }
    }

    /// Battery % per arm; also renews the event mask, which a reconnection clears.
    func poll(done: @escaping @Sendable ([Int?]) -> Void) {
        queue.async {
            guard self.isRunning else { return done([nil, nil]) }
            var levels: [Int?] = [nil, nil]
            for arm in 0..<2 {
                _ = sk_g1_report_inputs(Int32(arm), UInt16(1 << 8 | 1 << 3), nil)  // TOUCH, TILT
                var mv: Int32 = 0, pct: Int32 = 0, charging: Int32 = 0
                if sk_g1_battery(Int32(arm), &mv, &pct, &charging) == 1 { levels[arm] = Int(pct) }
            }
            done(levels)
        }
    }

    // MARK: queue

    private func drain() {
        while true {
            let next: Job? = lock.withLock {
                defer { waiting = nil }
                if waiting == nil { busy = false }
                return waiting
            }
            switch next {
            case nil: return
            case .grey(let f): draw(f)
            case .live(let f): drawLive(f)
            }
        }
    }

    /// keepLive: a sharpened live frame. The video's bitmap and the 16-level one both stay on the arms, so
    /// switching between them sends only what changed (the video redraws only the parts that change, and the
    /// rest still shows this sharper picture of the same content).
    private func draw(_ f: GrayFrame, keepLive: Bool = false) {
        if keepLive { sharpened = f } else { last = f }
        guard isRunning, f.width == width, f.height == height else { return }
        if !keepLive { stopLive() }
        if screen == nil { screen = sk_create_bitmap(Int32(f.width), Int32(f.height)) }
        guard let screen else { return }
        f.pixels.withUnsafeBufferPointer {   // only the pixels that changed go over the air
            sk_write(screen, $0.baseAddress, Int32(f.width), Int32(f.height), Int32(f.width), 0, 0,
                     Int32(f.dither ? SK_DITHER_FLOYD_STEINBERG : SK_DITHER_NONE))
        }
        sk_clear()
        if visible { sk_draw(screen, Int32(dx), 0) }
        sk_flush()  // returns once the previous update is shown: natural back-pressure
    }

    /// Sends a frame as one VIDEO record per arm, once both arms' queues are empty: a newer frame that
    /// arrives meanwhile replaces this one, so what shows is never older than one frame.
    private func drawLive(_ f: GrayFrame) {
        guard isRunning, f.width == width, f.height == height else { return }
        lastLive = f
        guard visible else { return }  // shown again by setVisible
        if live == nil { startLive() }
        guard let l = live else { return draw(f) }  // no arena room: fall back to 16 levels
        let deadline = Date().addingTimeInterval(2)
        while linkBusy() {
            if lock.withLock({ waiting != nil }) || Date() > deadline { return }  // superseded, or stuck
            Thread.sleep(forTimeInterval: 0.008)
        }
        var bits = [UInt8](repeating: 0, count: width * height)
        for i in bits.indices where f.pixels[i] >= 80 { bits[i] = 1 }  // 80, not 128: keeps thin antialiased text whole
        var n = 0
        guard let rec = bits.withUnsafeBufferPointer({
            sk_g1_video_encode(l.encoder, $0.baseAddress, 0, Self.recordMax, &n)
        }) else { return }  // too big for one record: wait for the next frame
        send(rec, n, l)
        let changed = lastBits.count == bits.count ? zip(bits, lastBits).reduce(0) { $0 + ($1.0 == $1.1 ? 0 : 1) } : bits.count
        if changed > Self.movement { movedAt = Date() }
        lastBits = bits
        scheduleSharpen()
    }

    /// Redraws the newest live frame in 16 levels once nothing has moved for `sharpenAfter` seconds.
    /// Runs on the queue between frames, and only if no newer frame is waiting.
    private func scheduleSharpen() {
        guard let wait = sharpenAfter, !sharpenPending else { return }
        sharpenPending = true
        queue.asyncAfter(deadline: .now() + max(0.05, movedAt.addingTimeInterval(wait).timeIntervalSinceNow)) { [weak self] in
            guard let self else { return }
            self.sharpenPending = false
            guard self.isRunning, self.visible, self.live != nil, let f = self.lastLive, f != self.sharpened else { return }
            if Date() < self.movedAt.addingTimeInterval(wait) { return self.scheduleSharpen() }  // moved meanwhile
            if self.lock.withLock({ self.waiting != nil }) { return }  // a newer frame is next; it reschedules
            self.draw(f, keepLive: true)
        }
    }

    private func send(_ rec: UnsafePointer<UInt8>, _ n: Int, _ l: Live) {
        // The area both eyes see: left panel from column dx, right panel from row dy.
        for (arm, x, y) in [(Int32(0), Int32(dx), Int32(0)), (Int32(1), Int32(0), Int32(dy))] {
            sk_g1_write_arena(arm, l.buf, rec, n)
            sk_g1_video(arm, l.bitmap, UInt32(l.stride), UInt32(width), UInt32(height), x, y, 15, l.buf, UInt32(n), l.state)
        }
    }

    private func linkBusy() -> Bool {
        (0..<2).contains { arm in
            var st = sk_g1_state()
            sk_g1_get_state(Int32(arm), &st)
            return st.present != 0 && st.connected != 0 && st.queued > 0
        }
    }

    private func startLive() {
        // Blank the panels: the video sends only rows that change, so nothing old may stay on them.
        sk_clear()
        sk_flush()
        let stride = ((width + 7) / 8 + 3) & ~3, bitmapBytes = stride * height
        let stateBytes = Int(sk_g1_video_state()), need = UInt32(bitmapBytes + stateBytes + Self.recordMax)
        var base = sk_g1_alloc(need)
        if base < 0, let screen {  // no room for both (about 185 of 256 KB): give up sharpening
            sk_unload_bitmap(screen); self.screen = nil
            base = sk_g1_alloc(need)
        }
        guard base >= 0, let encoder = sk_g1_video_encoder_new(Int32(width), Int32(height)) else { return }
        let b = UInt32(base)
        // The decoder needs a zeroed bitmap: PackBits runs of 128 zeros, a few hundred bytes on the air.
        var runs: [UInt8] = []
        var left = bitmapBytes
        while left > 0 {
            let k = min(left, 128)
            runs += k == 1 ? [0, 0] : [UInt8(bitPattern: Int8(1 - k)), 0]
            left -= k
        }
        for arm in Int32(0)..<2 { sk_g1_write_arena_rle(arm, b, UInt16(bitmapBytes), runs, runs.count) }
        lastBits = []
        sharpened = nil
        live = Live(base: b, bitmap: b, state: b + UInt32(bitmapBytes), buf: b + UInt32(bitmapBytes + stateBytes),
                    stride: stride, encoder: encoder)
    }

    /// Frees the video's memory. The 16-level draw that follows covers the whole area, so nothing is erased first.
    private func stopLive() {
        guard let l = live else { return }
        live = nil
        sk_g1_video_encoder_free(l.encoder)
        sk_g1_free(l.base)
    }

    private func listen(_ arm: Int) {
        Thread.detachNewThread { [self] in
            var event = sk_g1_event()
            while isRunning {
                guard sk_g1_next_event(Int32(arm), &event, 500) == 1, Int(event.type) == SK_G1_EVENT_INPUT else { continue }
                onInput?(arm, Int(event.trigger), event.a)
            }
        }
    }
}

/// The glasses as the UI sees them.
@MainActor
final class Glasses: ObservableObject {
    enum Status: Equatable { case idle, connecting, ready, failed(String) }

    @Published private(set) var status = Status.idle
    @Published private(set) var battery: [Int?] = [nil, nil]  // left, right %
    @Published var brightness = 21.0 { didSet { engine.setBrightness(Int(brightness)) } }
    /// Look-up mode: shown only while the head is tilted up past `lookUpAngle`.
    @Published var lookUp = false { didSet { applyLookUp() } }
    @Published var lookUpAngle = 15 { didSet { applyLookUp() } }

    let engine = GlassesEngine()
    var size: (width: Int, height: Int) { (engine.width, engine.height) }
    var onGesture: ((_ arm: Int, Gesture) -> Void)?

    private var shownByTilt = true
    private var pollTask: Task<Void, Never>?

    init() {
        engine.onInput = { [weak self] arm, trigger, value in
            Task { @MainActor in self?.input(arm: arm, trigger: trigger, value: value) }
        }
    }

    func connect() {
        guard status != .connecting, status != .ready else { return }
        status = .connecting
        engine.start { error in
            Task { @MainActor in
                self.status = error.map(Status.failed) ?? .ready
                guard error == nil else { return }
                self.engine.setBrightness(Int(self.brightness))
                self.applyLookUp()
                self.startPolling()
            }
        }
    }

    func disconnect() {
        pollTask?.cancel()
        engine.stop()
        status = .idle
    }

    /// What the glasses show, for the app's preview: at most 6 updates a second.
    @Published private(set) var preview: CGImage?
    /// False while look-up mode or Pause hides the display.
    @Published private(set) var shown = true
    /// Hidden by hand: Pause on the phone, Siri, the Action button or the Live Activity.
    @Published var paused = false { didSet { if paused != oldValue { applyLookUp() } } }
    /// Live frames that stop changing for a second are redrawn in 16 levels.
    @Published var sharpen = true { didSet { engine.setSharpen(after: sharpen ? 1.0 : nil) } }
    private var previewAt = Date.distantPast
    private var previewPending: GrayFrame?

    func show(_ frame: GrayFrame) { engine.show(frame); updatePreview(frame) }
    /// Fast 1-bit path for moving screens: only the changed pixels, range-coded on the glasses.
    func showLive(_ frame: GrayFrame) {
        engine.showLive(frame)
        var f = frame  // the preview shows what the glasses show: 1 bit, then sharpened when still
        if !sharpen { f.pixels = f.pixels.map { $0 >= 80 ? 255 : 0 } }
        updatePreview(f)
    }

    private func updatePreview(_ f: GrayFrame) {
        let wait = 1.0 / 6 - Date().timeIntervalSince(previewAt)
        if wait <= 0 { previewAt = Date(); preview = f.image; return }
        if previewPending == nil {
            DispatchQueue.main.asyncAfter(deadline: .now() + wait) { [weak self] in
                guard let self, let p = self.previewPending else { return }
                self.previewPending = nil
                self.updatePreview(p)
            }
        }
        previewPending = f
    }

    /// Glasses connected before: their arms' identifiers are saved.
    var paired: Bool { UserDefaults.standard.string(forKey: "g1.left") != nil }

    /// Forget the paired arms (to use another pair).
    func forget() { disconnect(); engine.forgetGlasses() }

    private func startPolling() {
        pollTask?.cancel()
        pollTask = Task {
            while !Task.isCancelled {
                let levels = await withCheckedContinuation { c in engine.poll { c.resume(returning: $0) } }
                battery = levels
                try? await Task.sleep(for: .seconds(60))
            }
        }
    }

    private func applyLookUp() {
        guard status == .ready else { return }
        if lookUp {
            shownByTilt = false
            shown = false
            engine.setVisible(false)
            engine.watchPitch(low: -90, high: lookUpAngle)  // fires when looking up past the angle
        } else {
            engine.watchPitch(low: -90, high: 90)
            shown = !paused
            engine.setVisible(!paused)
        }
    }

    private func input(arm: Int, trigger: Int, value: UInt32) {
        switch trigger {
        case 8:
            if let g = Gesture(rawValue: value) { onGesture?(arm, g) }
        case 3 where lookUp:
            let pitch = Int(Int32(bitPattern: value))
            let up = pitch >= lookUpAngle
            guard up != shownByTilt else { return }
            shownByTilt = up
            shown = up && !paused
            engine.setVisible(up && !paused)
            // 5° of hysteresis: hide below angle - 5, show again above the angle.
            engine.watchPitch(low: up ? lookUpAngle - 5 : -90, high: up ? 90 : lookUpAngle)
        default: break
        }
    }
}

extension GrayFrame {
    /// A grey CGImage of the frame (the preview tints it).
    var image: CGImage? {
        guard let provider = CGDataProvider(data: Data(pixels) as CFData) else { return nil }
        return CGImage(width: width, height: height, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: width,
                       space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGBitmapInfo(rawValue: 0), provider: provider,
                       decode: nil, shouldInterpolate: false, intent: .defaultIntent)
    }
}
