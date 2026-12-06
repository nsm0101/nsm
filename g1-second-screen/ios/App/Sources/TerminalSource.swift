import Citadel
import Foundation
import NIOCore
import NIOSSH
import SwiftTerm

/// LAPTOP // TERMINAL: a shell on a computer over SSH, emulated by SwiftTerm on the phone and drawn
/// as text into the glasses' binocular area. Run `claude` in it, as in the demo.
@MainActor
final class TerminalSource: GlassesSource, TerminalDelegate, ObservableObject {
    let title = "LAPTOP // TERMINAL"
    var changed: (() -> Void)?
    @Published private(set) var state = "not connected"

    let font = Canvas.mono(11.5)
    private(set) var cols = 77, rows = 32
    private var terminal: Terminal!
    private var writer: TTYStdinWriter?
    private var session: Task<Void, Never>?
    private var server: Server?

    init(width: Int, height: Int) {
        let cell = ("M" as NSString).size(withAttributes: [.font: font])
        cols = Int(CGFloat(width - 4) / cell.width)
        rows = Int(CGFloat(height - 24) / ceil(cell.height))
        terminal = Terminal(delegate: self, options: TerminalOptions(cols: cols, rows: rows))
    }

    func connect(_ s: Server) {
        server = s
        session?.cancel()
        session = Task { await run(s) }
    }

    /// Reconnects at once, skipping the backoff (after a network change or a long time in the background).
    /// tmux on the computer keeps the session, so this picks up where it was.
    func reconnect(_ to: Server? = nil) { if session != nil, let s = to ?? server { connect(s) } }

    func disconnect() { session?.cancel(); session = nil; writer = nil; state = "not connected"; changed?() }

    /// Keys from the phone (a hardware keyboard, the on-screen field or the key row).
    func send(_ text: String) { send(bytes: Array(text.utf8)) }

    func send(bytes: [UInt8]) {
        guard let writer else { return }
        Task { try? await writer.write(ByteBuffer(bytes: bytes)) }
    }

    /// Keeps trying: 3, 5, 8, 12, 20, then every 30 s, until cancelled.
    private func run(_ s: Server) async {
        let waits: [UInt64] = [3, 5, 8, 12, 20]
        var attempt = 0
        while !Task.isCancelled {
            state = "connecting to \(s.host)…"; changed?()
            do {
                let client = try await SSHHub.shared.client(for: s)
                attempt = 0
                let pty = SSHChannelRequestEvent.PseudoTerminalRequest(
                    wantReply: true, term: "xterm-256color", terminalCharacterWidth: cols, terminalRowHeight: rows,
                    terminalPixelWidth: 0, terminalPixelHeight: 0, terminalModes: SSHTerminalModes([:]))
                try await client.withPTY(pty) { inbound, outbound in
                    await MainActor.run {
                        self.writer = outbound
                        self.state = "\(s.user)@\(s.host)"
                        if !s.command.isEmpty { self.send(s.command + "\r") }
                    }
                    for try await chunk in inbound {
                        let buffer: ByteBuffer
                        switch chunk { case .stdout(let b), .stderr(let b): buffer = b }
                        let bytes = Array(buffer.readableBytesView)
                        await MainActor.run { self.terminal.feed(byteArray: bytes); self.changed?() }
                    }
                }
                state = "session ended"
            } catch {
                state = error.localizedDescription
            }
            writer = nil
            changed?()
            let wait = attempt < waits.count ? waits[attempt] : 30
            attempt += 1
            try? await Task.sleep(nanoseconds: wait * 1_000_000_000)
        }
    }

    func draw(_ c: Canvas) {
        c.header(title, right: state)
        let line = ceil(("M" as NSString).size(withAttributes: [.font: font]).height)
        let cursor = terminal.getCursorLocation()
        for row in 0..<rows {
            guard let l = terminal.getLine(row: row) else { continue }
            let y = 24 + CGFloat(row) * line
            c.text(l.translateToString(trimRight: true), x: 2, y: y, font: font)
            if row == cursor.y {
                let w = ("M" as NSString).size(withAttributes: [.font: font]).width
                c.fill(CGRect(x: 2 + CGFloat(cursor.x) * w, y: y + line - 2, width: w, height: 2), level: 0.8)
            }
        }
    }

    // MARK: TerminalDelegate

    nonisolated func send(source: Terminal, data: ArraySlice<UInt8>) {
        let bytes = Array(data)
        Task { @MainActor in self.send(bytes: bytes) }  // the emulator's answers (cursor reports…)
    }
}
