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
    var fps: Int { live ? 20 : 4 }

    private var latest: CGImage?
    private var session: Task<Void, Never>?
    private let width: Int, height: Int

    init(width: Int, height: Int) { self.width = width; self.height = height }

    private var server: Server?
    func connect(_ s: Server) { server = s; session?.cancel(); session = Task { await run(s) } }
    private func restart() { if session != nil, let s = server { connect(s) } }
    /// Reconnects at once (after a network change or a long time in the background).
    func reconnect() { restart() }
    func deactivate() { session?.cancel(); session = nil; state = "paused" }

    private func run(_ s: Server) async {
        while !Task.isCancelled {
            state = "connecting to \(s.host)…"
            do {
                let client = try await SSHHub.shared.client(for: s)
                let cmd = "PATH=$HOME/.local/bin:$HOME/bin:/usr/local/bin:/opt/homebrew/bin:$PATH g1-screen \(width) \(height) \(fps) \(view)"
                var png = PNGStream()
                state = "\(s.host) screen"
                for try await chunk in try await client.executeCommandStream(cmd) {
                    guard case .stdout(let b) = chunk else { continue }
                    for data in png.feed(Array(b.readableBytesView)) {
                        if let img = UIImage(data: data)?.cgImage { latest = img; changed?() }
                    }
                }
            } catch {
                state = error.localizedDescription
            }
            try? await Task.sleep(nanoseconds: 5_000_000_000)
        }
    }

    func draw(_ c: Canvas) {
        if let latest { c.image(latest) } else { c.titleCard("LAPTOP // SCREEN", subtitle: state) }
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
