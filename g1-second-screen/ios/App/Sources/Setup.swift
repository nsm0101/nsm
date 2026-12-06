import Citadel
import Network
import NIOCore
import SwiftUI

/// What the computer still needs, checked over SSH with `g1-screen --check`, and a one-tap install of the
/// laptop helpers (bundled in the app) with their Python packages.
@MainActor
final class ComputerSetup: ObservableObject {
    enum Step: Equatable {
        case unknown, checking, ok, problem(String)
        var ok: Bool { self == .ok }
    }

    @Published private(set) var login = Step.unknown    // SSH login with this phone's key
    @Published private(set) var helpers = Step.unknown  // g1-screen, g1-input, g1-notify and their packages
    @Published private(set) var screen = Step.unknown   // allowed to capture the screen
    @Published private(set) var input = Step.unknown    // allowed to move the mouse and type
    @Published private(set) var installing = false
    @Published private(set) var log = ""

    static let helperNames = ["g1-screen", "g1-input", "g1-notify"]
    /// On a Mac the installer also builds this native helper (ScreenCaptureKit + CGEvent) with the Mac's own
    /// swiftc, and g1-screen / g1-input hand over to it. Without Xcode's command line tools, Python does the job.
    static let native = "g1-mac.swift"
    private var mac = false

    var computerReady: Bool { [login, helpers, screen, input].allSatisfy(\.ok) }

    func check(_ s: Server) async {
        login = .checking
        let client: SSHClient
        do {
            client = try await SSHHub.shared.client(for: s)
            login = .ok
        } catch {
            let text = error.localizedDescription
            login = .problem(text.localizedCaseInsensitiveContains("auth")
                             ? "The computer doesn't know this phone yet. Sign in once with its password (it isn't kept)."
                             : text.localizedCaseInsensitiveContains("refused")
                             ? "\(s.host) isn't accepting SSH. On a Mac: System Settings → General → Sharing → turn on Remote Login."
                             : "Can't reach \(s.host): \(text)")
            helpers = .unknown; screen = .unknown; input = .unknown
            return
        }
        helpers = .checking
        let out = (try? await client.executeCommand("\(Server.path) g1-screen --check 2>/dev/null; true", mergeStreams: true))
            .map { String(buffer: $0) } ?? ""
        var found: [String: String] = [:]
        for line in out.split(separator: "\n") {
            let kv = line.split(separator: "=", maxSplits: 1).map(String.init)
            if kv.count == 2 { found[kv[0]] = kv[1] }
        }
        mac = found["os"] == "Darwin"
        if found["deps"] == nil {
            helpers = .problem("Not installed yet.")
        } else if let deps = found["deps"], deps != "ok" {
            helpers = .problem("Python packages \(deps).")
        } else if let tool = ["g1-input", "g1-notify"].first(where: { found[$0] != "ok" }) {
            helpers = .problem("\(tool) is missing.")
        } else {
            helpers = .ok
        }
        screen = switch found["screen"] {
        case "ok", "unknown": .ok
        case "denied": .problem("On the Mac: System Settings → Privacy & Security → Screen Recording → turn on sshd-keygen-wrapper.")
        case "wayland": .problem("Log in to an X11 session: a Wayland desktop can't be captured.")
        default: .unknown
        }
        input = switch found["input"] {
        case "ok", "unknown": .ok
        case "denied": .problem("On the Mac: System Settings → Privacy & Security → Accessibility → turn on sshd-keygen-wrapper.")
        case let v? where v.hasPrefix("missing"): .problem("Install xdotool on the computer: sudo apt install xdotool")
        default: .unknown
        }
    }

    /// One password login that adds this phone's key, then checks again.
    func signIn(_ s: Server, password: String) async {
        login = .checking
        do {
            try await SSHKeys.authorize(s, password: password)
            await check(s)
        } catch {
            login = .problem("Password sign-in didn't work (\(error.localizedDescription)). "
                             + "Check the user name, or share the key and add it to ~/.ssh/authorized_keys yourself.")
        }
    }

    /// Copies the helpers to ~/.local/bin and installs their Python packages, then checks again.
    func install(_ s: Server) async {
        installing = true
        log = ""
        defer { installing = false }
        var cmd = "mkdir -p ~/.local/bin; "
        for name in Self.helperNames {
            guard let url = Bundle.main.url(forResource: name, withExtension: nil), let data = try? Data(contentsOf: url) else { continue }
            cmd += "python3 -c \"import base64,sys;open(sys.argv[1],'wb').write(base64.b64decode(sys.argv[2]))\" "
                + "~/.local/bin/\(name) \(data.base64EncodedString()) && chmod +x ~/.local/bin/\(name) && echo 'installed \(name)'; "
        }
        if let url = Bundle.main.url(forResource: Self.native, withExtension: nil), let data = try? Data(contentsOf: url) {
            cmd += "if [ \"$(uname)\" = Darwin ] && xcode-select -p >/dev/null 2>&1; then mkdir -p ~/.local/share/g1 && "
                + "python3 -c \"import base64,sys;open(sys.argv[1],'wb').write(base64.b64decode(sys.argv[2]))\" "
                + "~/.local/share/g1/g1-mac.swift \(data.base64EncodedString()) && "
                + "swiftc -O -o ~/.local/bin/g1-mac ~/.local/share/g1/g1-mac.swift 2>&1 && echo 'built g1-mac (native)'; fi; "
        }
        // The Python packages are only needed where g1-mac isn't: Linux, or a Mac without the command line tools.
        cmd += "if ! command -v g1-mac >/dev/null; then P='mss pillow'; [ \"$(uname)\" = Darwin ] && P=\"$P pyobjc-framework-Quartz pyobjc-framework-ApplicationServices\"; "
            + "python3 -m pip install --user -q $P 2>&1 || python3 -m pip install --user --break-system-packages -q $P 2>&1; "
            + "echo 'packages: done'; fi; true"
        do {
            let client = try await SSHHub.shared.client(for: s)
            log = String(buffer: try await client.executeCommand("export \(Server.path); \(cmd)", mergeStreams: true))
        } catch {
            log = error.localizedDescription
        }
        await check(s)
    }
}

/// Computers on this Wi-Fi with Remote Login on (Bonjour `_ssh._tcp`), so adding the Mac is one tap.
@MainActor
final class NearbyComputers: ObservableObject {
    @Published private(set) var found: [String] = []
    private var browser: NWBrowser?

    func start() {
        guard browser == nil else { return }
        let b = NWBrowser(for: .bonjour(type: "_ssh._tcp", domain: nil), using: .tcp)
        b.browseResultsChangedHandler = { results, _ in
            let names = results.compactMap { r -> String? in
                if case .service(let name, _, _, _) = r.endpoint { return name } else { return nil }
            }
            Task { @MainActor in self.found = Array(Set(names)).sorted() }
        }
        b.start(queue: .main)
        browser = b
    }

    func stop() { browser?.cancel(); browser = nil }

    /// The address to use for a found computer: the service's name resolves on the local network.
    /// macOS names its SSH service after the computer, e.g. "Sam's MacBook Air", and its .local host name
    /// is the same with spaces as hyphens and other punctuation dropped.
    static func host(for name: String) -> String {
        let kept = name.map { $0 == " " ? "-" : $0 }.filter { $0.isLetter || $0.isNumber || $0 == "-" }
        return String(kept) + ".local"
    }
}

/// The first-run checklist on the Glasses tab: each step says what's wrong and offers the one action that
/// fixes it. It folds away once everything works.
struct SetupCard: View {
    @ObservedObject var setup: ComputerSetup
    @Binding var tab: Tab
    @EnvironmentObject var model: AppModel
    @EnvironmentObject var glasses: Glasses
    @State private var password = ""

    private var steps: [(title: String, state: ComputerSetup.Step)] {
        let glassesStep: ComputerSetup.Step = switch glasses.status {
        case .ready: .ok
        case .connecting: .checking
        case .failed(let e): .problem(e)
        case .idle: .problem("Put the glasses in the open case, then connect.")
        }
        let computer: ComputerSetup.Step = model.servers.isEmpty ? .problem("Add the laptop you want on the glasses.") : .ok
        return [("Glasses", glassesStep), ("Computer", computer), ("Sign-in", setup.login),
                ("Laptop helpers", setup.helpers), ("Screen access", setup.screen), ("Touchpad access", setup.input)]
    }

    var body: some View {
        let done = steps.filter { $0.state.ok }.count
        VStack(alignment: .leading, spacing: 14) {
            HStack(alignment: .firstTextBaseline) {
                Text("Set up").font(.title3.weight(.semibold))
                Spacer()
                Text("\(done) of \(steps.count)").font(.subheadline.monospacedDigit()).foregroundStyle(.secondary)
            }
            ProgressView(value: Double(done), total: Double(steps.count)).tint(Theme.accent)
            ForEach(steps, id: \.title) { step in
                row(step.title, step.state)
            }
        }
        .padding(16)
        .background(Theme.surface, in: RoundedRectangle(cornerRadius: 20, style: .continuous))
        .animation(.spring(duration: 0.35), value: done)
    }

    @ViewBuilder private func row(_ title: String, _ state: ComputerSetup.Step) -> some View {
        HStack(alignment: .top, spacing: 12) {
            icon(state).frame(width: 22)
            VStack(alignment: .leading, spacing: 6) {
                Text(title).font(.subheadline.weight(.semibold))
                if case .problem(let why) = state {
                    Text(why).font(.footnote).foregroundStyle(.secondary).fixedSize(horizontal: false, vertical: true)
                    action(title)
                }
            }
            Spacer(minLength: 0)
        }
    }

    private func signIn(_ s: Server) {
        let p = password
        password = ""
        Task { await setup.signIn(s, password: p) }
    }

    @ViewBuilder private func icon(_ state: ComputerSetup.Step) -> some View {
        switch state {
        case .ok: Image(systemName: "checkmark.circle.fill").foregroundStyle(Theme.accent)
        case .checking: ProgressView().controlSize(.small)
        case .problem: Image(systemName: "circle.dashed").foregroundStyle(.orange)
        case .unknown: Image(systemName: "circle").foregroundStyle(.secondary)
        }
    }

    @ViewBuilder private func action(_ title: String) -> some View {
        let s = model.server
        switch title {
        case "Glasses":
            Button("Connect glasses") { glasses.connect() }.buttonStyle(.borderedProminent).foregroundStyle(.black)
        case "Computer":
            Button("Add a computer") { tab = .settings }.buttonStyle(.borderedProminent).foregroundStyle(.black)
        case "Sign-in":
            if let s {
                VStack(alignment: .leading, spacing: 8) {
                    HStack {
                        SecureField("\(s.user)'s password on \(s.name)", text: $password)
                            .textContentType(.password)
                            .padding(10)
                            .background(Theme.background, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                            .onSubmit { signIn(s) }
                        Button("Sign in") { signIn(s) }
                            .buttonStyle(.borderedProminent).foregroundStyle(.black)
                            .disabled(password.isEmpty)
                    }
                    HStack {
                        ShareLink(item: SSHKeys.publicKeyLine) { Label("Share key instead", systemImage: "key") }
                        Spacer()
                        Button("Check again") { Task { await setup.check(s) } }
                    }
                    .font(.footnote)
                }
            }
        case "Laptop helpers":
            if let s {
                Button {
                    Task { await setup.install(s) }
                } label: {
                    Label(setup.installing ? "Installing…" : "Install on the laptop", systemImage: "arrow.down.to.line")
                }
                .buttonStyle(.borderedProminent).foregroundStyle(.black)
                .disabled(setup.installing)
            }
        default:
            if let s { Button("Check again") { Task { await setup.check(s) } }.buttonStyle(.bordered) }
        }
    }
}
