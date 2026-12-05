import Citadel
import NIOCore
import SwiftUI
import UIKit

/// The iPhone as the laptop's touchpad and keyboard: commands for `g1-input` (server/g1-input) on the
/// shared SSH connection. Moves are summed and sent at most 60 times a second, so a fast swipe is a few
/// small lines rather than hundreds.
@MainActor
final class LaptopInput: ObservableObject {
    @Published private(set) var state = "not connected"
    @Published var speed = 1.6  // pointer points per finger point, before acceleration

    private var writer: TTYStdinWriter?
    private var session: Task<Void, Never>?
    private var server: Server?
    private var pending = (dx: 0.0, dy: 0.0, scrollX: 0.0, scrollY: 0.0)
    private var flushing = false
    private(set) var dragging = false

    var ready: Bool { writer != nil }

    func connect(_ s: Server) {
        guard server != s || session == nil else { return }
        server = s
        session?.cancel()
        session = Task { await run(s) }
    }

    /// Reconnects at once (network change, back from the background).
    func reconnect() { if let server { self.server = nil; connect(server) } }

    private func run(_ s: Server) async {
        let waits: [UInt64] = [2, 3, 5, 8, 12]
        var attempt = 0
        while !Task.isCancelled {
            state = "connecting…"
            do {
                let client = try await SSHHub.shared.client(for: s)
                try await client.withExec("\(Server.path) exec g1-input") { inbound, outbound in
                    await MainActor.run { self.writer = outbound; self.state = "ready"; attempt = 0 }
                    for try await chunk in inbound {
                        if case .stderr(let b) = chunk {  // e.g. g1-input missing, or no Accessibility permission
                            let text = String(buffer: b).trimmingCharacters(in: .whitespacesAndNewlines)
                            await MainActor.run { if !text.isEmpty { self.state = text } }
                        }
                    }
                }
                state = "g1-input stopped: is it installed on the computer?"
            } catch {
                state = error.localizedDescription
            }
            writer = nil
            try? await Task.sleep(nanoseconds: (attempt < waits.count ? waits[attempt] : 20) * 1_000_000_000)
            attempt += 1
        }
    }

    private func send(_ line: String) {
        guard let writer else { return }
        Task { try? await writer.write(ByteBuffer(string: line + "\n")) }
    }

    // MARK: commands

    /// A finger moved by (dx, dy) points at `velocity` points a second: faster swipes go further.
    func move(dx: Double, dy: Double, velocity: Double) {
        let gain = speed * (1 + min(velocity / 900, 2.2))
        pending.dx += dx * gain
        pending.dy += dy * gain
        scheduleFlush()
    }

    /// Natural scrolling: content follows the fingers.
    func scroll(dx: Double, dy: Double) {
        pending.scrollX -= dx * 1.4
        pending.scrollY -= dy * 1.4
        scheduleFlush()
    }

    func click(right: Bool = false) { flush(); send("c \(right ? "right" : "left")") }
    func drag(_ down: Bool) { flush(); dragging = down; send("b left \(down ? "down" : "up")") }
    func type(_ text: String) { if !text.isEmpty { send("t " + text.replacingOccurrences(of: "\n", with: " ")) } }
    func key(_ name: String) { send("k " + name) }

    private func scheduleFlush() {
        guard !flushing else { return }
        flushing = true
        DispatchQueue.main.asyncAfter(deadline: .now() + 1.0 / 60) { [weak self] in self?.flush() }
    }

    private func flush() {
        flushing = false
        let p = pending
        pending = (0, 0, 0, 0)
        if abs(p.dx) >= 0.05 || abs(p.dy) >= 0.05 { send(String(format: "m %.1f %.1f", p.dx, p.dy)) }
        if abs(p.scrollX) >= 0.5 || abs(p.scrollY) >= 0.5 { send(String(format: "s %.0f %.0f", p.scrollX, p.scrollY)) }
    }
}

/// The touch surface, with UIKit's recognizers for the multi-finger gestures SwiftUI lacks:
/// one finger moves, tap clicks, two fingers scroll, two-finger tap right-clicks, hold then drag
/// drags, pinch zooms the glasses' view of the screen.
struct TouchSurface: UIViewRepresentable {
    let input: LaptopInput
    var onPinch: (Int) -> Void

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> UIView {
        let v = UIView()
        v.isMultipleTouchEnabled = true
        let c = context.coordinator
        let move = UIPanGestureRecognizer(target: c, action: #selector(Coordinator.move(_:)))
        move.maximumNumberOfTouches = 1
        let scroll = UIPanGestureRecognizer(target: c, action: #selector(Coordinator.scroll(_:)))
        scroll.minimumNumberOfTouches = 2
        scroll.maximumNumberOfTouches = 2
        let tap = UITapGestureRecognizer(target: c, action: #selector(Coordinator.tap(_:)))
        let rightTap = UITapGestureRecognizer(target: c, action: #selector(Coordinator.rightTap(_:)))
        rightTap.numberOfTouchesRequired = 2
        let hold = UILongPressGestureRecognizer(target: c, action: #selector(Coordinator.hold(_:)))
        hold.minimumPressDuration = 0.35
        let pinch = UIPinchGestureRecognizer(target: c, action: #selector(Coordinator.pinch(_:)))
        for r in [move, scroll, tap, rightTap, hold, pinch] { v.addGestureRecognizer(r) }
        return v
    }

    func updateUIView(_ uiView: UIView, context: Context) { context.coordinator.parent = self }

    @MainActor
    final class Coordinator: NSObject {
        var parent: TouchSurface
        private var holdAt = CGPoint.zero
        private var pinched = false
        private let tick = UIImpactFeedbackGenerator(style: .light)
        private let thud = UIImpactFeedbackGenerator(style: .medium)

        init(_ parent: TouchSurface) { self.parent = parent }

        @objc func move(_ r: UIPanGestureRecognizer) {
            let t = r.translation(in: r.view), v = r.velocity(in: r.view)
            parent.input.move(dx: t.x, dy: t.y, velocity: hypot(v.x, v.y))
            r.setTranslation(.zero, in: r.view)
        }

        @objc func scroll(_ r: UIPanGestureRecognizer) {
            let t = r.translation(in: r.view)
            parent.input.scroll(dx: t.x, dy: t.y)
            r.setTranslation(.zero, in: r.view)
        }

        @objc func tap(_ r: UITapGestureRecognizer) { tick.impactOccurred(); parent.input.click() }
        @objc func rightTap(_ r: UITapGestureRecognizer) { tick.impactOccurred(); parent.input.click(right: true) }

        @objc func hold(_ r: UILongPressGestureRecognizer) {
            let p = r.location(in: r.view)
            switch r.state {
            case .began:
                thud.impactOccurred()
                holdAt = p
                parent.input.drag(true)
            case .changed:
                parent.input.move(dx: p.x - holdAt.x, dy: p.y - holdAt.y, velocity: 0)
                holdAt = p
            default:
                if parent.input.dragging { parent.input.drag(false) }
            }
        }

        @objc func pinch(_ r: UIPinchGestureRecognizer) {
            switch r.state {
            case .began: pinched = false
            case .changed where !pinched && (r.scale > 1.3 || r.scale < 0.77):
                pinched = true
                tick.impactOccurred()
                parent.onPinch(r.scale > 1 ? 1 : -1)
            default: break
            }
        }
    }
}

struct TouchpadPanel: View {
    @ObservedObject var input: LaptopInput
    @ObservedObject var screen: ScreenSource
    @Binding var tab: Tab
    @EnvironmentObject var model: AppModel
    @State private var typing = false
    @State private var text = ""
    @State private var clearing = false
    @FocusState private var focused: Bool

    var body: some View {
        Group {
            if let s = model.servers.first {
                VStack(spacing: 12) {
                    statusBar
                    ZStack {
                        RoundedRectangle(cornerRadius: 26, style: .continuous).fill(Theme.surface)
                        RoundedRectangle(cornerRadius: 26, style: .continuous).strokeBorder(Theme.line)
                        VStack(spacing: 6) {
                            Image(systemName: "hand.point.up.left").font(.system(size: 30, weight: .light))
                            Text("Drag to move · tap to click\nTwo fingers: scroll, tap for right-click\nHold, then drag to drag · pinch to zoom the glasses")
                                .font(.footnote).multilineTextAlignment(.center)
                        }
                        .foregroundStyle(.secondary.opacity(0.6))
                        .allowsHitTesting(false)
                        TouchSurface(input: input) { screen.stepZoom($0) }
                    }
                    .accessibilityLabel("Touchpad for \(s.name)")
                    if typing {
                        TextField("Type on the computer, then return", text: $text)
                            .textInputAutocapitalization(.never).autocorrectionDisabled()
                            .focused($focused)
                            .onSubmit { input.key("return"); clearing = true; text = ""; focused = true }
                            .padding(12)
                            .background(Theme.surface, in: RoundedRectangle(cornerRadius: 12, style: .continuous))
                            .onChange(of: text) { old, new in  // letters go as they're typed; deletes too
                                if clearing { clearing = false; return }
                                if new.count > old.count, new.hasPrefix(old) { input.type(String(new.dropFirst(old.count))) }
                                else if new.count < old.count { for _ in 0..<(old.count - new.count) { input.key("backspace") } }
                            }
                    }
                    controls
                }
                .padding(16)
                .background(Theme.background)
                .onAppear { input.connect(s); if model.kind != .screen { model.kind = .screen } }
            } else {
                ContentUnavailableView {
                    Label("No computer yet", systemImage: "laptopcomputer")
                } description: {
                    Text("Add your laptop in Settings to use this phone as its touchpad.")
                } actions: {
                    Button("Add a computer") { tab = .settings }.buttonStyle(.borderedProminent).foregroundStyle(.black)
                }
                .background(Theme.background)
            }
        }
        .navigationTitle("Touchpad")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var statusBar: some View {
        HStack(spacing: 8) {
            Circle().fill(input.ready ? Theme.accent : .gray).frame(width: 8, height: 8)
            Text(input.ready ? "Controlling \(model.servers.first?.name ?? "laptop")" : input.state)
                .font(.footnote.weight(.medium)).lineLimit(1)
            Spacer()
            Text(screen.zoomViews[min(screen.zoom, screen.zoomViews.count - 1)].label)
                .font(.footnote.weight(.semibold).monospacedDigit())
                .padding(.horizontal, 10).padding(.vertical, 4)
                .background(Theme.surface, in: Capsule())
                .accessibilityLabel("Glasses zoom")
        }
    }

    private var controls: some View {
        HStack(spacing: 10) {
            pill("Left click", "cursorarrow.click") { input.click() }
            pill("Right click", "contextualmenu.and.cursorarrow") { input.click(right: true) }
            pill(typing ? "Hide keyboard" : "Keyboard", "keyboard") { typing.toggle(); focused = typing }
            pill("Zoom", "plus.magnifyingglass") { screen.stepZoom(1) }
        }
    }

    private func pill(_ label: String, _ symbol: String, action: @escaping () -> Void) -> some View {
        Button(action: action) {
            Image(systemName: symbol).font(.title3).frame(maxWidth: .infinity, minHeight: 48)
                .background(Theme.surface, in: RoundedRectangle(cornerRadius: 14, style: .continuous))
        }
        .buttonStyle(Pressable())
        .accessibilityLabel(label)
    }
}
