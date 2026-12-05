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
    private var waiting: GrayFrame?   // lock
    private var busy = false          // lock
    private var running = false       // lock
    private var screen: OpaquePointer?  // queue: the bitmap on the arms (same address on both)
    private var visible = true          // queue
    private var last: GrayFrame?        // queue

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
        // Let the event listeners leave sk_g1_next_event (500 ms timeout) before the core goes away.
        queue.asyncAfter(deadline: .now() + 0.6) { self.screen = nil; skios_deinit() }
    }

    func forgetGlasses() { stop(); link.forget() }

    func show(_ frame: GrayFrame) {
        let start: Bool = lock.withLock {
            waiting = frame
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
            guard self.isRunning, let screen = self.screen else { return }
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
            let next: GrayFrame? = lock.withLock {
                defer { waiting = nil }
                if waiting == nil { busy = false }
                return waiting
            }
            guard let next else { return }
            draw(next)
        }
    }

    private func draw(_ f: GrayFrame) {
        last = f
        guard isRunning, f.width == width, f.height == height else { return }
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

    func show(_ frame: GrayFrame) { engine.show(frame) }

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
            engine.setVisible(false)
            engine.watchPitch(low: -90, high: lookUpAngle)  // fires when looking up past the angle
        } else {
            engine.watchPitch(low: -90, high: 90)
            engine.setVisible(true)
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
            engine.setVisible(up)
            // 5° of hysteresis: hide below angle - 5, show again above the angle.
            engine.watchPitch(low: up ? lookUpAngle - 5 : -90, high: up ? 90 : lookUpAngle)
        default: break
        }
    }
}
