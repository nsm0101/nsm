import Combine
import SwiftUI

/// The app's state: the glasses, the sources, and which one shows.
@MainActor
final class AppModel: ObservableObject {
    static let shared = AppModel()

    enum Kind: String, CaseIterable, Identifiable {
        case dashboard = "Status", terminal = "Terminal", screen = "Laptop screen", code = "Code timer", notes = "Notes"
        var id: String { rawValue }
        var symbol: String {
            switch self {
            case .dashboard: "clock"
            case .terminal: "terminal"
            case .screen: "display"
            case .code: "heart.text.square"
            case .notes: "text.alignleft"
            }
        }
    }

    let glasses: Glasses
    let dashboard = DashboardSource()
    let notes = NotesSource()
    let code = CodeSource()
    let terminal: TerminalSource
    let screen: ScreenSource

    @Published var kind = Kind.dashboard { didSet { if kind != oldValue { switchSource(from: oldValue) } } }
    @Published var servers: [Server] = (try? JSONDecoder().decode(
        [Server].self, from: UserDefaults.standard.data(forKey: "servers") ?? Data())) ?? [] {
        didSet { UserDefaults.standard.set(try? JSONEncoder().encode(servers), forKey: "servers") }
    }
    @Published var transitions = true
    private var sinks: Set<AnyCancellable> = []

    private var cardUntil = Date.distantPast
    private var pending = false

    private init() {
        let g = Glasses()
        glasses = g
        let size = g.size
        terminal = TerminalSource(width: size.width, height: size.height)
        screen = ScreenSource(width: size.width, height: size.height)
        for s in sources.values { s.changed = { [weak self] in self?.redraw() } }
        glasses.onGesture = { [weak self] arm, g in self?.gesture(arm: arm, g) }
        glasses.$battery.sink { [weak self] _ in DispatchQueue.main.async { self?.redraw() } }.store(in: &sinks)
        glasses.$status.sink { [weak self] _ in DispatchQueue.main.async { self?.redraw() } }.store(in: &sinks)
        source.activate()
    }

    var sources: [Kind: GlassesSource] {
        [.dashboard: dashboard, .terminal: terminal, .screen: screen, .code: code, .notes: notes]
    }

    var source: GlassesSource { sources[kind]! }

    func next(_ step: Int = 1) {
        let all = Kind.allCases, i = all.firstIndex(of: kind)!
        kind = all[(i + step + all.count) % all.count]
    }

    /// Text from Share or Shortcuts: straight onto the glasses.
    func showText(_ text: String) {
        notes.text = text
        kind = .notes
    }

    private func switchSource(from old: Kind) {
        sources[old]?.deactivate()
        source.activate()
        if kind == .terminal, terminal.state == "not connected", let s = servers.first { terminal.connect(s) }
        if kind == .screen, let s = servers.first { screen.connect(s) }
        if transitions {  // a short title card, as in the demo
            cardUntil = Date().addingTimeInterval(1.2)
            DispatchQueue.main.asyncAfter(deadline: .now() + 1.25) { [weak self] in self?.redraw() }
        }
        redraw()
    }

    /// Draws the active source, at most once per run-loop turn however often sources change.
    func redraw() {
        guard !pending else { return }
        pending = true
        DispatchQueue.main.async { [self] in
            pending = false
            dashboard.glassesBattery = glasses.battery
            let size = glasses.size
            let c = Canvas(width: size.width, height: size.height)
            if Date() < cardUntil {
                c.titleCard(source.title, subtitle: "hold right: next · hold left: back")
                glasses.show(c.frame())
            } else {
                source.draw(c)
                if kind == .screen && screen.live { glasses.showLive(c.frame()) } else { glasses.show(c.frame()) }
            }
        }
    }

    private func gesture(arm: Int, _ g: Gesture) {
        if g == .holdStart { next(arm == 1 ? 1 : -1); return }  // right hold: next, left hold: previous
        source.gesture(g, arm: arm)
    }
}
