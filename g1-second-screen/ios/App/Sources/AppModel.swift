import ActivityKit
import Citadel
import Combine
import NIOCore
import SwiftUI
import UIKit

/// The app's state: the glasses, the sources, and which one shows.
@MainActor
final class AppModel: ObservableObject {
    static let shared = AppModel()

    enum Kind: String, CaseIterable, Identifiable {
        case dashboard = "Status", terminal = "Terminal", screen = "Laptop screen", reader = "Reader", code = "Code timer", notes = "Notes"
        var id: String { rawValue }
        var symbol: String {
            switch self {
            case .dashboard: "clock"
            case .terminal: "terminal"
            case .screen: "display"
            case .reader: "text.viewfinder"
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
    /// The Mac's focused text, as text (needs g1-mac).
    let reader = ReaderSource()
    private let live = LiveStatus()
    /// This phone as the laptop's touchpad and keyboard.
    let input = LaptopInput()
    /// The first-run checklist's view of the computer.
    let setup = ComputerSetup()

    @Published var kind = Kind.dashboard { didSet { if kind != oldValue { switchSource(from: oldValue) } } }
    @Published var servers: [Server] = (try? JSONDecoder().decode(
        [Server].self, from: UserDefaults.standard.data(forKey: "servers") ?? Data())) ?? [] {
        didSet {
            UserDefaults.standard.set(try? JSONEncoder().encode(servers), forKey: "servers")
            if server != pick(oldValue) { reconnectAll() }
        }
    }
    /// The computer in use: Settings keeps several, the Laptop tab switches.
    @Published var currentID: UUID? = UserDefaults.standard.string(forKey: "server.current").flatMap(UUID.init) {
        didSet {
            UserDefaults.standard.set(currentID?.uuidString, forKey: "server.current")
            if currentID != oldValue { reconnectAll() }
        }
    }
    var server: Server? { pick(servers) }
    private func pick(_ list: [Server]) -> Server? { list.first { $0.id == currentID } ?? list.first }
    @Published var transitions = true
    /// The newest alert from the computer (`g1-notify`, e.g. a Claude Code hook), shown for 6 s.
    @Published private(set) var alert: (text: String, at: Date)?
    private var alertTask: Task<Void, Never>?
    private var backgroundAt: Date?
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
        glasses.$shown.sink { [weak self] shown in self?.screen.setPaused(!shown) }.store(in: &sinks)
        glasses.$shown.sink { [weak self] _ in DispatchQueue.main.async { self?.redraw() } }.store(in: &sinks)
        GlassesActions.togglePause = { [weak self] in self?.glasses.paused.toggle() }
        source.activate()
        NotificationCenter.default.addObserver(forName: SSHHub.networkChanged, object: nil, queue: .main) { [weak self] _ in
            Task { @MainActor in self?.reconnectAll() }
        }
        startAlerts()
        if let s = server { Task { await setup.check(s) } }
        if glasses.paired { glasses.connect() }  // glasses used before: connect at launch
    }

    // MARK: connections

    /// iOS closes network connections soon after the app leaves the screen. Back after more than 20 s:
    /// drop them all and reconnect at once (tmux keeps the terminal's session).
    func scene(_ phase: ScenePhase) {
        switch phase {
        case .background: backgroundAt = Date()
        case .active:
            if let at = backgroundAt, Date().timeIntervalSince(at) > 20 {
                Task { await SSHHub.shared.dropAll(); reconnectAll() }
            }
            backgroundAt = nil
        default: break
        }
    }

    /// The computer's details changed, or the network did: every channel starts again now.
    func reconnectAll() {
        let s = server
        terminal.reconnect(s)
        screen.reconnect(s)
        reader.reconnect(s)
        input.reconnect(s)
        alertTask?.cancel()
        alertTask = nil
        startAlerts()
        if let s { Task { await setup.check(s) } }
    }

    /// Follows ~/.g1/alerts on the computer (written by server/g1-notify) on the shared connection.
    private func startAlerts() {
        guard alertTask == nil, let s = server else { return }
        alertTask = Task { [weak self] in
            while !Task.isCancelled {
                do {
                    let client = try await SSHHub.shared.client(for: s)
                    var partial = ""
                    let cmd = "mkdir -p ~/.g1 && touch ~/.g1/alerts && exec tail -n0 -F ~/.g1/alerts"
                    for try await chunk in try await client.executeCommandStream(cmd) {
                        guard case .stdout(let b) = chunk else { continue }
                        partial += String(buffer: b)
                        while let nl = partial.firstIndex(of: "\n") {
                            let line = partial[..<nl].trimmingCharacters(in: .whitespaces)
                            partial = String(partial[partial.index(after: nl)...])
                            if !line.isEmpty { self?.show(alert: line) }
                        }
                    }
                } catch {}
                try? await Task.sleep(for: .seconds(10))
            }
        }
    }

    func show(alert text: String) {
        alert = (text, Date())
        UINotificationFeedbackGenerator().notificationOccurred(.warning)
        redraw()
        DispatchQueue.main.asyncAfter(deadline: .now() + 6.05) { [weak self] in self?.redraw() }
    }

    var sources: [Kind: GlassesSource] {
        [.dashboard: dashboard, .terminal: terminal, .screen: screen, .reader: reader, .code: code, .notes: notes]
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
        if kind == .terminal, terminal.state == "not connected", let s = server { terminal.connect(s) }
        if kind == .screen, let s = server { screen.connect(s) }
        if kind == .reader, let s = server { reader.connect(s) }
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
                if let a = alert, Date().timeIntervalSince(a.at) < 6 { c.banner(a.text) }
                if kind == .screen && screen.live { glasses.showLive(c.frame()) } else { glasses.show(c.frame()) }
            }
            live.update(glasses.status != .ready ? nil : GlassesActivity.ContentState(
                screen: kind.rawValue, symbol: kind.symbol, paused: glasses.paused,
                computer: server?.name, battery: glasses.battery.compactMap { $0 }.min()))
        }
    }

    private func gesture(arm: Int, _ g: Gesture) {
        if g == .holdStart { next(arm == 1 ? 1 : -1); return }  // right hold: next, left hold: previous
        source.gesture(g, arm: arm)
    }
}

/// The Live Activity on the Lock Screen and in the Dynamic Island while the glasses are connected:
/// what they show, the computer, the lower arm's battery, and a pause button.
@MainActor
final class LiveStatus {
    private var activity: Activity<GlassesActivity>?
    private var last: GlassesActivity.ContentState?

    func update(_ state: GlassesActivity.ContentState?) {
        guard state != last else { return }
        last = state
        if let state {
            if let a = activity {
                Task { await a.update(ActivityContent(state: state, staleDate: nil)) }
            } else if ActivityAuthorizationInfo().areActivitiesEnabled {
                activity = try? Activity.request(attributes: GlassesActivity(), content: ActivityContent(state: state, staleDate: nil))
            }
        } else if let a = activity {
            activity = nil
            Task { await a.end(nil, dismissalPolicy: .immediate) }
        }
    }
}
