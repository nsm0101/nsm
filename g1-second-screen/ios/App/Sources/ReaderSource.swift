import Citadel
import Foundation
import NIOCore
import UIKit

/// LAPTOP // READER: the text you're working in on the Mac (the focused field, a document, the terminal's
/// last lines), as text in the glasses' own type rather than a shrunk picture of the screen. `g1-mac read`
/// sends it over SSH only when it changes. Tap the TouchBar for bigger type, double-tap for smaller.
@MainActor
final class ReaderSource: GlassesSource, ObservableObject {
    let title = "LAPTOP // READER"
    var changed: (() -> Void)?
    @Published private(set) var state = "not connected"
    @Published var size = 1 { didSet { changed?() } }  // index into `sizes`
    static let sizes: [CGFloat] = [13, 16, 20, 26]

    private var app = "", window = "", text = "", caret = -1
    private var session: Task<Void, Never>?
    private var server: Server?

    func connect(_ s: Server) { server = s; session?.cancel(); session = Task { await run(s) } }
    func reconnect(_ to: Server? = nil) { if session != nil, let s = to ?? server { connect(s) } }
    func deactivate() { session?.cancel(); session = nil }

    func gesture(_ g: Gesture, arm: Int) {
        switch g {
        case .tap: size = min(size + 1, Self.sizes.count - 1)
        case .doubleTap: size = max(size - 1, 0)
        default: break
        }
    }

    private struct Snapshot: Decodable { let app: String, title: String, text: String, caret: Int }

    private func run(_ s: Server) async {
        while !Task.isCancelled {
            state = "connecting to \(s.host)…"
            changed?()
            do {
                let client = try await SSHHub.shared.client(for: s)
                var partial = Data()
                try await client.withExec("\(Server.path) exec g1-mac read") { inbound, _ in
                    for try await chunk in inbound {
                        switch chunk {
                        case .stdout(let b):
                            partial.append(contentsOf: b.readableBytesView)
                            while let nl = partial.firstIndex(of: 10) {
                                let line = partial[partial.startIndex..<nl]
                                partial = Data(partial[(nl + 1)...])
                                guard let snap = try? JSONDecoder().decode(Snapshot.self, from: line) else { continue }
                                await MainActor.run { self.take(snap) }
                            }
                        case .stderr(let b):
                            let t = String(buffer: b).trimmingCharacters(in: .whitespacesAndNewlines)
                            await MainActor.run {
                                self.state = t.contains("not found")
                                    ? "The reader needs the Mac helper: Settings → Install on the laptop (Mac only)."
                                    : t
                                self.changed?()
                            }
                        }
                    }
                }
            } catch {
                state = error.localizedDescription
                changed?()
            }
            try? await Task.sleep(for: .seconds(5))
        }
    }

    private func take(_ s: Snapshot) {
        app = s.app; window = s.title; text = s.text; caret = s.caret
        state = "reading"
        changed?()
    }

    func draw(_ c: Canvas) {
        let place = window.isEmpty || window == app ? app : "\(app) · \(window)"
        c.header("READER", right: place)
        guard !text.isEmpty else {
            c.paragraph(state == "reading" ? "Click into some text on the Mac." : state,
                        in: CGRect(x: 8, y: 34, width: c.width - 16, height: c.height - 40), font: Canvas.mono(15), level: 0.8)
            return
        }
        let font = Canvas.mono(Self.sizes[size])
        let cell = ("M" as NSString).size(withAttributes: [.font: font])
        let cols = max(8, Int((CGFloat(c.width) - 12) / cell.width))
        let lineHeight = ceil(cell.height * 1.12)
        let rows = max(1, Int((CGFloat(c.height) - 30) / lineHeight))
        let (lines, caretLine) = Self.wrap(text, caret: caret, cols: cols)
        // The caret's line sits two-thirds down, with what you just wrote above it.
        let last = min(lines.count, max(rows, caretLine + 1 + max(0, rows / 3)))
        let first = max(0, last - rows)
        for (i, line) in lines[first..<last].enumerated() {
            let n = first + i
            c.text(line, x: 6, y: 28 + CGFloat(i) * lineHeight, font: font, level: n == caretLine ? 1 : 0.72)
        }
    }

    /// Word-wraps into lines of `cols` characters and marks the caret with ▏; returns the caret's line.
    static func wrap(_ text: String, caret: Int, cols: Int) -> ([String], Int) {
        var t = text
        if caret >= 0, caret <= t.utf16.count, let i = String.Index(utf16Offset: caret, in: t).samePosition(in: t) {
            t.insert("▏", at: i)
        }
        // Terminals pad with blank lines below the prompt: drop them.
        while t.hasSuffix("\n") || t.hasSuffix(" ") { t.removeLast() }
        var out: [String] = [], caretLine = -1
        for para in t.split(separator: "\n", omittingEmptySubsequences: false) {
            var rest = Substring(para)
            repeat {
                var cut = rest.index(rest.startIndex, offsetBy: cols, limitedBy: rest.endIndex) ?? rest.endIndex
                if cut < rest.endIndex, let space = rest[..<cut].lastIndex(of: " "), space > rest.startIndex {
                    cut = rest.index(after: space)
                }
                let line = String(rest[..<cut])
                if line.contains("▏") { caretLine = out.count }
                out.append(line)
                rest = rest[cut...]
            } while !rest.isEmpty
        }
        return (out, caretLine < 0 ? out.count - 1 : caretLine)
    }
}
