// g1-mac: the laptop side of G1 Screen, native on macOS 13+. Built on the Mac by the app's installer:
//     swiftc -O -o ~/.local/bin/g1-mac g1-mac.swift
// `g1-screen` and `g1-input` hand over to it when it's installed, so the iOS app needs no change.
//
//   g1-mac screen W H FPS [--follow | --whole | --window NAME] [--zoom Z] [--invert auto|on|off]
//       Grey PNGs on stdout, like g1-screen. ScreenCaptureKit sends a frame only when something changed,
//       scales on the GPU and draws the pointer. Stdin: "v whole | v follow Z | v window NAME", "p on|off".
//   g1-mac input      The touchpad and keyboard commands of g1-input on stdin (m, c, b, s, t, k).
//   g1-mac check      key=value lines for the app's setup checklist.
// Both need permissions for sshd-keygen-wrapper: Screen Recording (screen) and Accessibility (input).

import AppKit
import ApplicationServices
import CoreGraphics
import CoreMedia
import Foundation
import ImageIO
import ScreenCaptureKit
import UniformTypeIdentifiers

setvbuf(stdout, nil, _IOFBF, 1 << 16)
let args = Array(CommandLine.arguments.dropFirst())

func which(_ tool: String) -> Bool {
    (ProcessInfo.processInfo.environment["PATH"] ?? "").split(separator: ":").contains {
        FileManager.default.isExecutableFile(atPath: "\($0)/\(tool)")
    }
}

/// Reads stdin line by line on a background thread.
func readLines(_ handle: @escaping @Sendable (String) -> Void) {
    Thread.detachNewThread {
        while let line = readLine(strippingNewline: true) { handle(line) }
        exit(0)  // the app closed the channel
    }
}

// MARK: - check

func check() {
    print("os=Darwin")
    print("native=ok")
    print("deps=ok")
    for tool in ["g1-input", "g1-notify"] { print("\(tool)=\(which(tool) ? "ok" : "missing")") }
    print("screen=\(CGPreflightScreenCaptureAccess() ? "ok" : "denied")")
    print("input=\(AXIsProcessTrusted() ? "ok" : "denied")")
}

// MARK: - screen

enum View: Equatable {
    case whole, follow(Double), window(String)
    init?(_ words: [String]) {
        switch words.first {
        case "whole": self = .whole
        case "follow": self = .follow(min(4, max(0.25, Double(words.dropFirst().first ?? "1") ?? 1)))
        case "window" where words.count > 1: self = .window(words.dropFirst().joined(separator: " "))
        default: return nil
        }
    }
}

final class Screen: NSObject, SCStreamOutput, SCStreamDelegate, @unchecked Sendable {
    let width: Int, height: Int, fps: Double, invert: String
    private let queue = DispatchQueue(label: "g1.screen")
    private var view: View
    private var stream: SCStream?
    private var display: SCDisplay?
    private var scale: CGFloat = 2          // pixels per point on the captured display
    private var box = CGRect.zero           // follow: the region shown, in the display's points
    private var outSize = (w: 0, h: 0)
    private var last = [UInt8]()
    private var paused = false

    init(width: Int, height: Int, fps: Double, view: View, invert: String) {
        self.width = width; self.height = height; self.fps = fps; self.view = view; self.invert = invert
    }

    func start() {
        if !CGPreflightScreenCaptureAccess() {
            FileHandle.standardError.write(Data("g1-screen: allow Screen Recording for sshd-keygen-wrapper (System Settings, Privacy & Security)\n".utf8))
        }
        Task { await self.configure(center: true) }
        // Follow: watch the mouse; pan only when it nears the edge of the box (fewer, cheaper updates).
        let timer = DispatchSource.makeTimerSource(queue: queue)
        timer.schedule(deadline: .now(), repeating: 1 / max(fps, 1))
        timer.setEventHandler { [weak self] in self?.followMouse() }
        timer.resume()
        readLines { [weak self] line in
            guard let self else { return }
            let words = line.split(separator: " ").map(String.init)
            self.queue.async {
                if words.first == "p", words.count == 2 { self.setPaused(words[1] == "on") }
                if words.first == "v", let v = View(Array(words.dropFirst())), v != self.view {
                    self.view = v
                    Task { await self.configure(center: true) }
                }
            }
        }
        withExtendedLifetime(timer) { dispatchMain() }
    }

    private func setPaused(_ p: Bool) {
        guard p != paused, let stream else { return }
        paused = p
        Task {
            if p { try? await stream.stopCapture() } else { try? await stream.startCapture() }
        }
        if !p { last = [] }  // send the next frame even if unchanged
    }

    private func mouse() -> CGPoint? {
        guard let d = display, let p = CGEvent(source: nil)?.location else { return nil }
        let b = CGDisplayBounds(d.displayID)
        return CGPoint(x: p.x - b.minX, y: p.y - b.minY)
    }

    /// Builds the filter and size for the current view and (re)starts the stream.
    private func configure(center: Bool) async {
        do {
            let content = try await SCShareableContent.excludingDesktopWindows(false, onScreenWindowsOnly: true)
            guard let d = content.displays.first(where: { $0.displayID == CGMainDisplayID() }) ?? content.displays.first else { return }
            queue.sync { display = d }
            scale = CGFloat(CGDisplayPixelsWide(d.displayID)) / CGFloat(d.width)
            if let mode = CGDisplayCopyDisplayMode(d.displayID) { scale = CGFloat(mode.pixelWidth) / CGFloat(mode.width) }
            let filter: SCContentFilter
            let config = SCStreamConfiguration()
            var source: CGSize
            switch queue.sync(execute: { view }) {
            case .whole:
                filter = SCContentFilter(display: d, excludingWindows: [])
                source = CGSize(width: d.width, height: d.height)
            case .window(let name):
                let n = name.lowercased()
                if let w = content.windows.first(where: {
                    $0.frame.width > 50 && (($0.owningApplication?.applicationName.lowercased().contains(n) ?? false)
                                            || ($0.title?.lowercased().contains(n) ?? false))
                }) {
                    filter = SCContentFilter(desktopIndependentWindow: w)  // even when covered by other windows
                    source = w.frame.size
                } else {
                    filter = SCContentFilter(display: d, excludingWindows: [])
                    source = CGSize(width: d.width, height: d.height)
                }
            case .follow(let zoom):
                filter = SCContentFilter(display: d, excludingWindows: [])
                source = CGSize(width: min(CGFloat(d.width), CGFloat(width) * zoom / scale),
                                height: min(CGFloat(d.height), CGFloat(height) * zoom / scale))
                queue.sync {
                    if center, let m = mouse() { box = CGRect(x: m.x - source.width / 2, y: m.y - source.height / 2, width: source.width, height: source.height) }
                    box.size = source
                    box = clamp(box)
                    config.sourceRect = box
                }
            }
            // Fit the source into the glasses' area, up or down.
            let k = min(CGFloat(width) / source.width, CGFloat(height) / source.height)
            outSize = (max(16, Int((source.width * k).rounded())), max(16, Int((source.height * k).rounded())))
            config.width = outSize.w
            config.height = outSize.h
            config.showsCursor = true
            config.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(max(1, fps.rounded())))
            config.pixelFormat = kCVPixelFormatType_32BGRA
            config.queueDepth = 3
            if let old = stream { try? await old.stopCapture() }
            let s = SCStream(filter: filter, configuration: config, delegate: self)
            try s.addStreamOutput(self, type: .screen, sampleHandlerQueue: queue)
            try await s.startCapture()
            queue.sync { stream = s; last = []; if paused { Task { try? await s.stopCapture() } } }
        } catch {
            FileHandle.standardError.write(Data("g1-screen: \(error.localizedDescription)\n".utf8))
            try? await Task.sleep(nanoseconds: 2_000_000_000)
            await configure(center: center)
        }
    }

    private func clamp(_ r: CGRect) -> CGRect {
        guard let d = display else { return r }
        var r = r
        r.origin.x = min(max(r.minX, 0), CGFloat(d.width) - r.width)
        r.origin.y = min(max(r.minY, 0), CGFloat(d.height) - r.height)
        return r
    }

    private func followMouse() {  // on queue
        guard case .follow = view, !paused, let stream, let m = mouse(), box.width > 0 else { return }
        var b = box
        let lo = CGPoint(x: b.minX + b.width * 0.2, y: b.minY + b.height * 0.2)
        let hi = CGPoint(x: b.minX + b.width * 0.8, y: b.minY + b.height * 0.8)
        if m.x < lo.x { b.origin.x -= lo.x - m.x } else if m.x > hi.x { b.origin.x += m.x - hi.x }
        if m.y < lo.y { b.origin.y -= lo.y - m.y } else if m.y > hi.y { b.origin.y += m.y - hi.y }
        b = clamp(b).integral
        guard b.origin != box.origin else { return }
        box = b
        let config = SCStreamConfiguration()
        config.sourceRect = b
        config.width = outSize.w
        config.height = outSize.h
        config.showsCursor = true
        config.minimumFrameInterval = CMTime(value: 1, timescale: CMTimeScale(max(1, fps.rounded())))
        config.pixelFormat = kCVPixelFormatType_32BGRA
        config.queueDepth = 3
        Task { try? await stream.updateConfiguration(config) }
    }

    func stream(_ stream: SCStream, didOutputSampleBuffer sample: CMSampleBuffer, of type: SCStreamOutputType) {
        guard type == .screen, !paused,
              let info = CMSampleBufferGetSampleAttachmentsArray(sample, createIfNecessary: false) as? [[SCStreamFrameInfo: Any]],
              let raw = info.first?[.status] as? Int, SCFrameStatus(rawValue: raw) == .complete,
              let pixels = CMSampleBufferGetImageBuffer(sample) else { return }
        CVPixelBufferLockBaseAddress(pixels, .readOnly)
        defer { CVPixelBufferUnlockBaseAddress(pixels, .readOnly) }
        let w = CVPixelBufferGetWidth(pixels), h = CVPixelBufferGetHeight(pixels), row = CVPixelBufferGetBytesPerRow(pixels)
        guard let base = CVPixelBufferGetBaseAddress(pixels)?.assumingMemoryBound(to: UInt8.self) else { return }
        var grey = [UInt8](repeating: 0, count: w * h)
        var sum = 0
        for y in 0..<h {
            let p = base + y * row
            for x in 0..<w {  // BGRA → luma (BT.601)
                let v = (Int(p[x * 4 + 2]) * 77 + Int(p[x * 4 + 1]) * 150 + Int(p[x * 4]) * 29) >> 8
                grey[y * w + x] = UInt8(v)
                sum += v
            }
        }
        if invert == "on" || (invert == "auto" && sum / max(1, w * h) > 128) {  // black is see-through on the G1
            for i in grey.indices { grey[i] = 255 - grey[i] }
        }
        guard grey != last else { return }
        last = grey
        guard let png = Self.png(grey, w, h) else { return }
        png.withUnsafeBytes { _ = fwrite($0.baseAddress, 1, png.count, stdout) }
        if fflush(stdout) != 0 { exit(0) }  // the app went away
    }

    func stream(_ stream: SCStream, didStopWithError error: Error) {
        FileHandle.standardError.write(Data("g1-screen: capture stopped: \(error.localizedDescription)\n".utf8))
        Task { await configure(center: false) }
    }

    static func png(_ grey: [UInt8], _ w: Int, _ h: Int) -> Data? {
        guard let provider = CGDataProvider(data: Data(grey) as CFData),
              let image = CGImage(width: w, height: h, bitsPerComponent: 8, bitsPerPixel: 8, bytesPerRow: w,
                                  space: CGColorSpaceCreateDeviceGray(), bitmapInfo: CGBitmapInfo(rawValue: 0),
                                  provider: provider, decode: nil, shouldInterpolate: false, intent: .defaultIntent) else { return nil }
        let out = NSMutableData()
        guard let dest = CGImageDestinationCreateWithData(out, UTType.png.identifier as CFString, 1, nil) else { return nil }
        CGImageDestinationAddImage(dest, image, nil)
        return CGImageDestinationFinalize(dest) ? out as Data : nil
    }
}

// MARK: - input

final class Input {
    private var held: CGMouseButton?
    private var lastClick = (time: 0.0, button: CGMouseButton.left, count: 0)
    private let bounds: CGRect = {
        var ids = [CGDirectDisplayID](repeating: 0, count: 16), n: UInt32 = 0
        CGGetActiveDisplayList(16, &ids, &n)
        return ids.prefix(Int(n)).map { CGDisplayBounds($0) }.reduce(CGRect.null) { $0.union($1) }
    }()
    private let keys: [String: CGKeyCode] = ["return": 36, "tab": 48, "space": 49, "backspace": 51, "escape": 53,
                                             "left": 123, "right": 124, "down": 125, "up": 126]

    private var pos: CGPoint { CGEvent(source: nil)?.location ?? .zero }
    private func post(_ e: CGEvent?) { e?.post(tap: .cghidEventTap) }

    func move(_ dx: Double, _ dy: Double) {
        let p = CGPoint(x: min(max(pos.x + dx, bounds.minX), bounds.maxX - 1), y: min(max(pos.y + dy, bounds.minY), bounds.maxY - 1))
        let type: CGEventType = held == .left ? .leftMouseDragged : held == .right ? .rightMouseDragged : .mouseMoved
        post(CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: p, mouseButton: held ?? .left))
    }

    func button(_ b: CGMouseButton, _ down: Bool, count: Int = 1) {
        let type: CGEventType = b == .left ? (down ? .leftMouseDown : .leftMouseUp) : (down ? .rightMouseDown : .rightMouseUp)
        let e = CGEvent(mouseEventSource: nil, mouseType: type, mouseCursorPosition: pos, mouseButton: b)
        e?.setIntegerValueField(.mouseEventClickState, value: Int64(count))
        post(e)
        held = down ? b : nil
    }

    func click(_ b: CGMouseButton, _ n: Int) {
        let now = ProcessInfo.processInfo.systemUptime
        var count = n
        if n == 1, lastClick.button == b, now - lastClick.time < 0.4 { count = lastClick.count + 1 }  // a quick second tap
        button(b, true, count: count)
        button(b, false, count: count)
        lastClick = (now, b, count)
    }

    func scroll(_ dx: Double, _ dy: Double) {
        post(CGEvent(scrollWheelEvent2Source: nil, units: .pixel, wheelCount: 2, wheel1: Int32(-dy), wheel2: Int32(-dx), wheel3: 0))
    }

    func type(_ text: String) {
        for ch in text {
            let units = Array(String(ch).utf16)
            for down in [true, false] {
                let e = CGEvent(keyboardEventSource: nil, virtualKey: 0, keyDown: down)
                e?.keyboardSetUnicodeString(stringLength: units.count, unicodeString: units)
                post(e)
            }
        }
    }

    func key(_ name: String) {
        guard let code = keys[name] else { return }
        for down in [true, false] { post(CGEvent(keyboardEventSource: nil, virtualKey: code, keyDown: down)) }
    }

    func run() {
        if !AXIsProcessTrusted() {
            FileHandle.standardError.write(Data("g1-input: allow Accessibility for sshd-keygen-wrapper (System Settings, Privacy & Security)\n".utf8))
        }
        while let line = readLine(strippingNewline: true) {
            let parts = line.split(separator: " ", maxSplits: 1).map(String.init)
            let rest = parts.count > 1 ? parts[1] : ""
            let nums = rest.split(separator: " ").compactMap { Double($0) }
            switch parts.first {
            case "m" where nums.count == 2: move(nums[0], nums[1])
            case "s" where nums.count == 2: scroll(nums[0], nums[1])
            case "c":
                let w = rest.split(separator: " ")
                click(w.first == "right" ? .right : .left, w.count > 1 ? Int(w[1]) ?? 1 : 1)
            case "b":
                let w = rest.split(separator: " ")
                if w.count == 2 { button(w[0] == "right" ? .right : .left, w[1] == "down") }
            case "t": type(rest)
            case "k": key(rest.trimmingCharacters(in: .whitespaces))
            default: break
            }
        }
    }
}

// MARK: - read

/// `g1-mac read`: the text you're working in, from the Accessibility API, for the glasses' reader view:
/// the focused field's text around the caret, the app and the window. One JSON line per change, checked
/// 4 times a second; only up to 2,400 characters are fetched, however long the document or scrollback.
final class Reader {
    private let system = AXUIElementCreateSystemWide()

    private func attr(_ e: AXUIElement, _ name: String) -> CFTypeRef? {
        var v: CFTypeRef?
        return AXUIElementCopyAttributeValue(e, name as CFString, &v) == .success ? v : nil
    }

    private func element(_ e: AXUIElement, _ name: String) -> AXUIElement? {
        guard let v = attr(e, name), CFGetTypeID(v) == AXUIElementGetTypeID() else { return nil }
        return (v as! AXUIElement)
    }

    private func string(_ e: AXUIElement, in range: CFRange) -> String? {
        var r = range, v: CFTypeRef?
        guard let param = AXValueCreate(.cfRange, &r),
              AXUIElementCopyParameterizedAttributeValue(e, kAXStringForRangeParameterizedAttribute as CFString, param, &v) == .success
        else { return nil }
        return v as? String
    }

    func snapshot() -> [String: Any] {
        var app = "", title = "", text = "", caret = -1
        if let a = element(system, kAXFocusedApplicationAttribute) {
            var pid: pid_t = 0
            AXUIElementGetPid(a, &pid)
            app = NSRunningApplication(processIdentifier: pid)?.localizedName ?? ""
            if let w = element(a, kAXFocusedWindowAttribute) { title = attr(w, kAXTitleAttribute) as? String ?? "" }
        }
        if let f = element(system, kAXFocusedUIElementAttribute) {
            let count = attr(f, kAXNumberOfCharactersAttribute) as? Int ?? 0
            var sel = CFRange(location: -1, length: 0)
            if let r = attr(f, kAXSelectedTextRangeAttribute), CFGetTypeID(r) == AXValueGetTypeID() {
                AXValueGetValue(r as! AXValue, .cfRange, &sel)
            }
            // No caret, or one at the very start of a long text (terminals): the end is where the action is.
            var at = sel.location < 0 || (sel.location == 0 && count > 2400) ? count : min(sel.location, count)
            if count > 0 {
                let start = max(0, min(at - 1800, count - 2400))
                if let s = string(f, in: CFRange(location: start, length: min(2400, count - start))) {
                    text = s; at -= start
                } else if let v = attr(f, kAXValueAttribute) as? String {
                    let u = Array(v.utf16), lo = max(0, min(at - 1800, u.count - 2400))
                    text = String(decoding: u[lo..<min(u.count, lo + 2400)], as: UTF16.self); at -= lo
                }
                caret = at
            } else if let s = attr(f, kAXSelectedTextAttribute) as? String, !s.isEmpty {
                text = s
            } else if let s = attr(f, kAXValueAttribute) as? String {
                text = s; caret = s.utf16.count
            } else {
                text = attr(f, kAXDescriptionAttribute) as? String ?? attr(f, kAXTitleAttribute) as? String ?? ""
            }
        }
        return ["app": app, "title": title, "text": text, "caret": caret]
    }

    func run() {
        guard AXIsProcessTrusted() else {
            FileHandle.standardError.write(Data("Accessibility is off: System Settings → Privacy & Security → Accessibility → sshd-keygen-wrapper\n".utf8))
            exit(1)
        }
        AXUIElementSetMessagingTimeout(system, 0.5)
        readLines { _ in }  // exits when the app closes the channel
        var last = Data()
        while true {
            if let json = try? JSONSerialization.data(withJSONObject: snapshot(), options: [.sortedKeys]), json != last {
                last = json
                FileHandle.standardOutput.write(json + Data("\n".utf8))
            }
            usleep(250_000)
        }
    }
}

// MARK: - main

switch args.first {
case "check":
    check()
case "input":
    Input().run()
case "read":
    Reader().run()
case "screen" where args.count >= 4:
    let w = Int(args[1]) ?? 540, h = Int(args[2]) ?? 471, fps = Double(args[3]) ?? 20
    var view = View.follow(1), invert = "auto", zoom = 1.0
    var i = 4
    while i < args.count {
        switch args[i] {
        case "--whole": view = .whole
        case "--follow": view = .follow(zoom)
        case "--window" where i + 1 < args.count: i += 1; view = .window(args[i])
        case "--zoom" where i + 1 < args.count: i += 1; zoom = Double(args[i]) ?? 1; if case .follow = view { view = .follow(zoom) }
        case "--invert" where i + 1 < args.count: i += 1; invert = args[i]
        default: break
        }
        i += 1
    }
    Screen(width: w, height: h, fps: fps, view: view, invert: invert).start()
default:
    FileHandle.standardError.write(Data("usage: g1-mac check | input | read | screen W H FPS [--follow|--whole|--window NAME] [--zoom Z]\n".utf8))
    exit(2)
}
