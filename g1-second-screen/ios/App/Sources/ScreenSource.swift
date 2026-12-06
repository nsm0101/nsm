import Citadel
import Foundation
import NIOCore
import UIKit

/// LAPTOP // SCREEN: the computer's desktop as grey PNGs from `g1-screen` (server/g1-screen) run over
/// SSH, sized on the laptop to the glasses' area so that nothing is scaled twice.
@MainActor
final class ScreenSource: GlassesSource, ObservableObject {
    let title = "LAPTOP // SCREEN"
    var changed: (() -> Void)?
    @Published private(set) var state = "not connected"
    /// Live: 1-bit through the firmware's video codec, 15-30 fps. Detail: 16 greys, about 1-5 fps.
    @Published var live = true { didSet { restart() } }
    /// Empty: follow the mouse at 1:1. Otherwise a window's app or title, e.g. "iPhone Mirroring".
    @Published var window = "" { didSet { restart() } }
    /// The whole desktop shrunk to fit (overrides window and follow). Small text is easier to read in Detail.
    @Published var fit = false { didSet { restart() } }
    private var view: String { fit ? "--whole" : window.isEmpty ? "--follow" : "--window " + shellQuote(window) }
    /// Low Power Mode halves Live's rate: the phone and the laptop do less, and 10 fps still follows typing.
    var fps: Int { live ? (ProcessInfo.processInfo.isLowPowerModeEnabled ? 10 : 20) : 4 }

    /// Tap on the glasses steps through these views, double-tap steps back: the chosen view, then 1:1
    /// and 2× around the mouse. Changed at once through g1-screen's stdin, with no restart.
    var zoomViews: [(label: String, view: String)] {
        let base = fit ? ("Whole", "whole") : window.isEmpty ? ("1:1", "follow 1") : ("Window", "window " + window)
        return base.1 == "follow 1"
            ? [("1:1", "follow 1"), ("2×", "follow 0.5"), ("Whole", "whole")]
            : [base, ("1:1", "follow 1"), ("2×", "follow 0.5")]
    }
    @Published private(set) var zoom = 0
    private var zoomShownUntil = Date.distantPast
    private var control: TTYStdinWriter?

    func stepZoom(_ step: Int) {
        let views = zoomViews
        zoom = (zoom + step + views.count) % views.count
        zoomShownUntil = Date().addingTimeInterval(1.2)
        if let control {
            Task { try? await control.write(ByteBuffer(string: "v \(views[zoom].view)\n")) }
        }
        changed?()
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.25) { [weak self] in self?.changed?() }
    }

    /// While the glasses hide the display (look-up mode), the laptop stops capturing: less work for the
    /// laptop, the phone and the link. The newest frame is sent as soon as it shows again.
    private var paused = false
    func setPaused(_ p: Bool) {
        guard p != paused else { return }
        paused = p
        if let control { Task { try? await control.write(ByteBuffer(string: "p \(p ? "on" : "off")\n")) } }
    }

    func gesture(_ g: Gesture, arm: Int) {
        switch g {
        case .tap: stepZoom(1)
        case .doubleTap: stepZoom(-1)
        default: break
        }
    }

    private var latest: CGImage?
    private var session: Task<Void, Never>?
    private let width: Int, height: Int

    init(width: Int, height: Int) { self.width = width; self.height = height }

    private var server: Server?
    func connect(_ s: Server) { server = s; zoom = 0; session?.cancel(); session = Task { await run(s) } }
    private func restart() { if session != nil, let s = server { connect(s) } }
    /// Reconnects at once (after a network change or a long time in the background).
    func reconnect(_ to: Server? = nil) { if session != nil, let s = to ?? server { connect(s) } }
    func deactivate() { session?.cancel(); session = nil; state = "paused" }

    private func run(_ s: Server) async {
        while !Task.isCancelled {
            state = "connecting to \(s.host)…"
            do {
                let client = try await SSHHub.shared.client(for: s)
                let cmd = "\(Server.path) g1-screen \(width) \(height) \(fps) \(view)"
                var png = PNGStream()
                state = "\(s.host) screen"
                try await client.withExec(cmd) { inbound, outbound in
                    await MainActor.run { self.control = outbound }
                    if await MainActor.run(body: { self.paused }) { try? await outbound.write(ByteBuffer(string: "p on\n")) }
                    for try await chunk in inbound {
                        guard case .stdout(let b) = chunk else { continue }
                        let frames = png.feed(Array(b.readableBytesView))
                        await MainActor.run {
                            for data in frames { if let img = UIImage(data: data)?.cgImage { self.latest = img; self.changed?() } }
                        }
                    }
                }
            } catch {
                state = error.localizedDescription
            }
            control = nil
            try? await Task.sleep(nanoseconds: 5_000_000_000)
        }
    }

    func draw(_ c: Canvas) {
        if let latest { c.image(latest) } else { c.titleCard("LAPTOP // SCREEN", subtitle: state) }
        if Date() < zoomShownUntil {  // which zoom, for a moment, bottom right
            let label = zoomViews[zoom].label, box = CGRect(x: CGFloat(c.width) - 96, y: CGFloat(c.height) - 40, width: 88, height: 32)
            c.fill(box, level: 0)
            c.stroke(box, width: 2)
            c.text(label, x: box.minX, y: box.minY + 6, font: Canvas.mono(16, .bold), align: .center, width: box.width)
        }
    }
}

/// Cuts a byte stream of concatenated PNG files into whole files (each ends with its IEND chunk).
struct PNGStream {
    private var buffer: [UInt8] = []
    private static let iend: [UInt8] = [0x49, 0x45, 0x4E, 0x44]

    mutating func feed(_ bytes: [UInt8]) -> [Data] {
        buffer += bytes
        var out: [Data] = []
        while let i = find(Self.iend), buffer.count >= i + 8 {
            out.append(Data(buffer[0..<(i + 8)]))  // IEND + its CRC
            buffer.removeFirst(i + 8)
        }
        if out.count > 1 { out = [out.last!] }       // behind: only the newest matters
        return out
    }

    private func find(_ needle: [UInt8]) -> Int? {
        guard buffer.count >= needle.count else { return nil }
        for i in 0...(buffer.count - needle.count) where buffer[i] == needle[0] && Array(buffer[i..<i + 4]) == needle {
            return i
        }
        return nil
    }
}

private func shellQuote(_ s: String) -> String { "'" + s.replacingOccurrences(of: "'", with: "'\\''") + "'" }
