import SwiftUI

/// One accent, the glasses' own phosphor green (kept below full saturation), on a green-tinted off-black.
enum Theme {
    static let accent = Color(red: 0.44, green: 0.82, blue: 0.60)
    static let background = Color(red: 0.043, green: 0.058, blue: 0.051)
    static let surface = Color(red: 0.085, green: 0.11, blue: 0.098)
    static let line = Color(red: 0.44, green: 0.82, blue: 0.60).opacity(0.16)
}

enum Tab: Hashable { case glasses, laptop, code, settings }

struct ContentView: View {
    @EnvironmentObject var model: AppModel
    @State private var tab = Tab.glasses

    var body: some View {
        TabView(selection: $tab) {
            NavigationStack { HomePanel(setup: model.setup, tab: $tab) }
                .tabItem { Label("Glasses", systemImage: "eyeglasses") }.tag(Tab.glasses)
            NavigationStack { LaptopPanel(tab: $tab) }
                .tabItem { Label("Laptop", systemImage: "laptopcomputer") }.tag(Tab.laptop)
            NavigationStack { CodePanel(code: model.code) }
                .tabItem { Label("Code", systemImage: "waveform.path.ecg") }.tag(Tab.code)
            NavigationStack { SettingsPanel() }
                .tabItem { Label("Settings", systemImage: "slider.horizontal.3") }.tag(Tab.settings)
        }
        .tint(Theme.accent)
        .preferredColorScheme(.dark)
    }
}

// MARK: - Glasses (home)

struct HomePanel: View {
    @ObservedObject var setup: ComputerSetup
    @Binding var tab: Tab
    @EnvironmentObject var model: AppModel
    @EnvironmentObject var glasses: Glasses

    /// The checklist shows until the glasses connect and the computer is fully set up.
    private var settingUp: Bool { glasses.status != .ready || model.servers.isEmpty || !setup.computerReady }

    var body: some View {
        List {
            Section {
                LensPreview()
                    .listRowInsets(EdgeInsets(top: 4, leading: 0, bottom: 0, trailing: 0))
                    .listRowBackground(Color.clear)
            }
            if settingUp {
                Section {
                    SetupCard(setup: setup, tab: $tab)
                        .listRowInsets(EdgeInsets())
                        .listRowBackground(Color.clear)
                }
            }
            Section {
                SourceStrip()
                    .listRowInsets(EdgeInsets())
                    .listRowBackground(Color.clear)
            } footer: {
                Text("On the glasses: hold the right TouchBar for the next screen, the left one to go back. Siri, Shortcuts and the Action button can switch screens and pause too.")
            }
            if let a = model.alert {
                Section {
                    HStack(alignment: .firstTextBaseline, spacing: 10) {
                        Image(systemName: "bell.badge").foregroundStyle(Theme.accent)
                        Text(a.text).lineLimit(2)
                        Spacer(minLength: 8)
                        Text(a.at, style: .relative).font(.caption.monospacedDigit()).foregroundStyle(.secondary)
                    }
                } header: { header("Last alert") }
            }
            Section {
                LabeledContent {
                    Slider(value: $glasses.brightness, in: 0...42, step: 1)
                } label: {
                    Label("Brightness", systemImage: "sun.max")
                }
                Toggle(isOn: $glasses.paused) { Label("Pause", systemImage: "pause.circle") }
                Toggle(isOn: $glasses.lookUp) { Label("Only when I look up", systemImage: "arrow.up.circle") }
                if glasses.lookUp {
                    Stepper(value: $glasses.lookUpAngle, in: 5...40) {
                        Text("Look-up angle  ") + Text("\(glasses.lookUpAngle)°").monospacedDigit().foregroundStyle(.secondary)
                    }
                }
                Toggle(isOn: $model.transitions) { Label("Title cards when switching", systemImage: "rectangle.on.rectangle") }
            } header: { header("Display") }
            ScreenSettings(screen: model.screen)
            ReaderSettings(reader: model.reader)
            Section {
                NotesEditor(notes: model.notes)
            } header: { header("Notes and prompter") }
        }
        .themed()
        .navigationTitle("Glasses")
        .toolbar {
            if glasses.status == .ready {
                Menu {
                    Button("Disconnect", systemImage: "bolt.horizontal") { glasses.disconnect() }
                    Button("Forget these glasses", systemImage: "trash", role: .destructive) { glasses.forget() }
                } label: {
                    Image(systemName: "ellipsis.circle")
                }
            }
        }
    }
}

/// What the glasses show right now, as the wearer sees it: green light, black see-through.
struct LensPreview: View {
    @EnvironmentObject var model: AppModel
    @EnvironmentObject var glasses: Glasses

    var body: some View {
        ZStack {
            RoundedRectangle(cornerRadius: 26, style: .continuous)
                .fill(RadialGradient(colors: [Color(white: 0.07), .black], center: .center, startRadius: 10, endRadius: 260))
            if glasses.status == .ready, let img = glasses.preview {
                Image(decorative: img, scale: 1)
                    .resizable()
                    .interpolation(.medium)
                    .aspectRatio(contentMode: .fit)
                    .colorMultiply(Theme.accent)
                    .shadow(color: Theme.accent.opacity(0.35), radius: 6)
                    .padding(12)
                    .opacity(glasses.shown ? 1 : 0.18)
                    .animation(.easeOut(duration: 0.25), value: glasses.shown)
                if !glasses.shown {
                    Label(glasses.paused ? "Paused" : "Hidden until you look up", systemImage: "eye.slash")
                        .font(.footnote.weight(.medium))
                        .padding(.horizontal, 12).padding(.vertical, 7)
                        .background(.ultraThinMaterial, in: Capsule())
                }
            } else {
                connectPrompt
            }
        }
        .aspectRatio(540.0 / 471.0, contentMode: .fit)
        .overlay(RoundedRectangle(cornerRadius: 26, style: .continuous).strokeBorder(Theme.line))
        .overlay(alignment: .topLeading) { statusChip.padding(12) }
        .overlay(alignment: .bottomTrailing) { battery.padding(14) }
        .accessibilityElement(children: .contain)
        .accessibilityLabel("Glasses preview, \(statusText)")
    }

    @ViewBuilder private var connectPrompt: some View {
        VStack(spacing: 14) {
            Image(systemName: "eyeglasses").font(.system(size: 40, weight: .light)).foregroundStyle(Theme.accent.opacity(0.8))
            if case .failed(let e) = glasses.status {
                Text(e).font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center).lineLimit(3)
            } else {
                Text("Open the charging case nearby, then connect.")
                    .font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center)
            }
            Button {
                glasses.connect()
            } label: {
                Text(glasses.status == .connecting ? "Connecting…" : isFailed ? "Try again" : "Connect glasses")
                    .font(.body.weight(.semibold))
                    .frame(minWidth: 170)
            }
            .buttonStyle(.borderedProminent)
            .foregroundStyle(.black)
            .disabled(glasses.status == .connecting)
        }
        .padding(28)
    }

    private var isFailed: Bool { if case .failed = glasses.status { true } else { false } }

    private var statusChip: some View {
        HStack(spacing: 6) {
            Circle().fill(statusColor).frame(width: 7, height: 7)
            Text(glasses.status == .ready ? model.source.title : statusText)
                .font(.caption.weight(.semibold).monospaced())
        }
        .padding(.horizontal, 10).padding(.vertical, 6)
        .background(.ultraThinMaterial, in: Capsule())
    }

    @ViewBuilder private var battery: some View {
        if glasses.status == .ready, let l = glasses.battery[0], let r = glasses.battery[1] {
            Text("L \(l)%  R \(r)%")
                .font(.caption2.weight(.medium).monospacedDigit())
                .foregroundStyle(.secondary)
        }
    }

    private var statusText: String {
        switch glasses.status {
        case .idle: "Not connected"
        case .connecting: "Connecting…"
        case .ready: "Connected"
        case .failed: "Connection failed"
        }
    }

    private var statusColor: Color {
        switch glasses.status {
        case .ready: Theme.accent
        case .connecting: .yellow.opacity(0.8)
        case .failed: .red.opacity(0.85)
        case .idle: .gray
        }
    }
}

/// The sources as tiles: one tap shows it on the glasses.
struct SourceStrip: View {
    @EnvironmentObject var model: AppModel

    var body: some View {
        ScrollView(.horizontal, showsIndicators: false) {
            HStack(spacing: 10) {
                ForEach(AppModel.Kind.allCases) { k in
                    let on = model.kind == k
                    Button {
                        withAnimation(.spring(duration: 0.3)) { model.kind = k }
                    } label: {
                        VStack(alignment: .leading, spacing: 16) {
                            Image(systemName: k.symbol).font(.title3.weight(.medium))
                            Text(k.rawValue).font(.subheadline.weight(.semibold)).lineLimit(1)
                        }
                        .frame(width: 96, alignment: .leading)
                        .padding(14)
                        .background(on ? Theme.accent : Theme.surface, in: RoundedRectangle(cornerRadius: 18, style: .continuous))
                        .foregroundStyle(on ? Color.black : Color.primary)
                    }
                    .buttonStyle(Pressable())
                    .accessibilityAddTraits(on ? .isSelected : [])
                }
            }
            .padding(.vertical, 4)
        }
        .sensoryFeedback(.selection, trigger: model.kind)
    }
}

struct Pressable: ButtonStyle {
    func makeBody(configuration: Configuration) -> some View {
        configuration.label
            .scaleEffect(configuration.isPressed ? 0.96 : 1)
            .animation(.spring(duration: 0.2), value: configuration.isPressed)
    }
}

struct NotesEditor: View {
    let notes: NotesSource
    @State private var text = ""

    var body: some View {
        TextEditor(text: $text)
            .frame(minHeight: 120)
            .font(.callout.monospaced())
            .scrollContentBackground(.hidden)
        Button("Show on glasses", systemImage: "arrow.up.forward.square") { AppModel.shared.showText(text) }
            .disabled(text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            .onAppear { text = notes.text }
    }
}

struct ScreenSettings: View {
    @ObservedObject var screen: ScreenSource
    @EnvironmentObject var glasses: Glasses
    @State private var window = ""

    var body: some View {
        Section {
            Picker("Quality", selection: $screen.live) {
                Text("Live").tag(true)
                Text("Detail").tag(false)
            }
            .pickerStyle(.segmented)
            if screen.live {
                Toggle(isOn: $glasses.sharpen) { Label("Sharpen when still", systemImage: "scope") }
            }
            Toggle(isOn: $screen.fit) { Label("Fit the whole desktop", systemImage: "arrow.down.right.and.arrow.up.left") }
            TextField("Window, e.g. iPhone Mirroring", text: $window)
                .disabled(screen.fit)
                .textInputAutocapitalization(.never)
                .autocorrectionDisabled()
                .onSubmit { screen.window = window }
                .onAppear { window = screen.window }
        } header: {
            header("Laptop screen")
        } footer: {
            Text((screen.live
                 ? "Live moves at up to 20 fps in 1 bit. With Sharpen on, it switches to 16 greys a second after the picture stops moving. With no window, it follows the mouse at full size."
                 : "Detail shows 16 greys at a few frames a second. Best with Fit, where text is small.")
                 + " On the glasses, tap the TouchBar to zoom in, double-tap to zoom out.")
        }
    }
}

struct ReaderSettings: View {
    @ObservedObject var reader: ReaderSource
    @EnvironmentObject var model: AppModel

    var body: some View {
        Section {
            Picker("Text size", selection: $reader.size) {
                ForEach(ReaderSource.sizes.indices, id: \.self) { i in Text("\(Int(ReaderSource.sizes[i]))").tag(i) }
            }
            .pickerStyle(.segmented)
            Button("Show the reader", systemImage: "text.viewfinder") { model.kind = .reader }
        } header: {
            header("Reader (Mac)")
        } footer: {
            Text("Shows the text you're working in on the Mac, in the glasses' own type: sharp at any size and light on the link. Tap the TouchBar for bigger type, double-tap for smaller.")
        }
    }
}

// MARK: - Terminal

struct TerminalPanel: View {
    @ObservedObject var terminal: TerminalSource
    @Binding var tab: Tab
    @EnvironmentObject var model: AppModel
    @State private var line = ""
    @FocusState private var focused: Bool

    private let keys: [(String, [UInt8])] = [("esc", [27]), ("tab", [9]), ("^C", [3]), ("^D", [4]),
                                             ("↑", [27, 91, 65]), ("↓", [27, 91, 66]), ("←", [27, 91, 68]),
                                             ("→", [27, 91, 67]), ("⇧⇥", [27, 91, 90])]

    var body: some View {
        Group {
            if let s = model.server {
                List {
                    Section {
                        HStack(spacing: 10) {
                            Circle().fill(connected ? Theme.accent : .gray).frame(width: 8, height: 8)
                            Text(terminal.state).font(.callout.monospaced()).lineLimit(1)
                            Spacer()
                            Button(connected ? "Show" : "Connect") {
                                if !connected { terminal.connect(s) }
                                model.kind = .terminal
                            }
                            .buttonStyle(.bordered)
                        }
                    } header: { header(s.name) }
                    Section {
                        TextField("Command, then return", text: $line)
                            .font(.body.monospaced())
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($focused)
                            .onSubmit { terminal.send(line + "\r"); line = ""; focused = true }
                        ScrollView(.horizontal, showsIndicators: false) {
                            HStack(spacing: 8) {
                                ForEach(keys, id: \.0) { k in
                                    Button(k.0) { terminal.send(bytes: k.1) }
                                        .font(.callout.monospaced().weight(.medium))
                                        .padding(.horizontal, 14).padding(.vertical, 9)
                                        .background(Theme.surface, in: RoundedRectangle(cornerRadius: 10, style: .continuous))
                                        .buttonStyle(Pressable())
                                }
                            }
                        }
                    } header: { header("Type") } footer: {
                        Text("A Bluetooth keyboard types straight into the terminal while this tab is open.")
                    }
                }
                .themed()
            } else {
                ContentUnavailableView {
                    Label("No computer yet", systemImage: "laptopcomputer")
                } description: {
                    Text("Add your laptop in Settings. The terminal then shows on the glasses and reconnects by itself.")
                } actions: {
                    Button("Add a computer") { tab = .settings }.buttonStyle(.borderedProminent).foregroundStyle(.black)
                }
                .background(Theme.background)
            }
        }
    }

    private var connected: Bool { terminal.state.contains("@") }
}

// MARK: - Laptop: touchpad and terminal

/// Everything that works the laptop, in one place. What's chosen here is also what the glasses show.
struct LaptopPanel: View {
    @Binding var tab: Tab
    @EnvironmentObject var model: AppModel
    @AppStorage("laptop.mode") private var mode = "touchpad"

    var body: some View {
        Group {
            if mode == "touchpad" {
                TouchpadPanel(input: model.input, screen: model.screen, tab: $tab)
            } else {
                TerminalPanel(terminal: model.terminal, tab: $tab)
            }
        }
        .navigationTitle("Laptop")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .principal) {
                Picker("Laptop", selection: $mode) {
                    Label("Touchpad", systemImage: "hand.point.up.left").tag("touchpad")
                    Label("Terminal", systemImage: "apple.terminal").tag("terminal")
                }
                .pickerStyle(.segmented)
                .frame(width: 240)
            }
        }
        .toolbar {
            if model.servers.count > 1 {
                ToolbarItem(placement: .topBarTrailing) {
                    Menu {
                        Picker("Computer", selection: $model.currentID) {
                            ForEach(model.servers) { Text($0.name).tag(Optional($0.id)) }
                        }
                    } label: {
                        Image(systemName: "laptopcomputer.and.arrow.down")
                    }
                    .accessibilityLabel("Switch computer")
                }
            }
        }
        .onAppear { show(mode) }
        .onChange(of: mode) { _, m in show(m) }
        .sensoryFeedback(.selection, trigger: mode)
    }

    private func show(_ m: String) {
        guard !model.servers.isEmpty else { return }
        model.kind = m == "touchpad" ? .screen : .terminal
    }
}

// MARK: - Code timer

struct CodePanel: View {
    let code: CodeSource
    @EnvironmentObject var model: AppModel
    @State private var kg = 20.0
    @State private var log = ""

    var body: some View {
        List {
            Section {
                HStack {
                    Text("Weight")
                    Spacer()
                    Text("\(kg.formatted()) kg").font(.title2.weight(.semibold).monospacedDigit())
                    Stepper("Weight", value: $kg, in: 1...120, step: 1).labelsHidden()
                }
                .onChange(of: kg) { _, v in code.kg = v }
                Button("Start code on glasses", systemImage: "play.fill") { code.kg = kg; code.start(); model.kind = .code }
                    .font(.body.weight(.semibold))
                Button("End and show log", systemImage: "stop") { code.end(); log = code.transcript }
            } footer: {
                Text("Simulation and teaching only. Doses follow the CloseDose PALS simulator; confirm with your institution's resources. TouchBar: tap check · double epi · triple shock.")
            }
            if !log.isEmpty {
                Section {
                    Text(log).font(.caption.monospaced()).textSelection(.enabled)
                    ShareLink(item: log)
                } header: { header("Log") }
            }
        }
        .themed()
        .navigationTitle("Code timer")
    }
}

// MARK: - Settings

struct SettingsPanel: View {
    @EnvironmentObject var model: AppModel
    @State private var draft = Server()
    @State private var saved = false
    @StateObject private var nearby = NearbyComputers()

    private var valid: Bool {
        !draft.host.trimmingCharacters(in: .whitespaces).isEmpty && !draft.user.isEmpty && (1...65535).contains(draft.port)
    }

    var body: some View {
        List {
            if !nearby.found.isEmpty {
                Section {
                    ForEach(nearby.found, id: \.self) { name in
                        let host = NearbyComputers.host(for: name)
                        Button {
                            draft.name = name
                            draft.host = host
                        } label: {
                            HStack {
                                Label(name, systemImage: "laptopcomputer")
                                Spacer()
                                if draft.host == host { Image(systemName: "checkmark").foregroundStyle(Theme.accent) }
                            }
                        }
                        .foregroundStyle(.primary)
                    }
                } header: {
                    header("On this Wi-Fi")
                } footer: {
                    Text("Computers with Remote Login on. Tap one, then add your user name on it.")
                }
            }
            if !model.servers.isEmpty {
                Section {
                    ForEach(model.servers) { s in
                        Button {
                            model.currentID = s.id
                            draft = s
                            saved = true
                        } label: {
                            HStack {
                                Label(s.name, systemImage: "laptopcomputer")
                                Spacer()
                                if s.id == model.server?.id { Image(systemName: "checkmark").foregroundStyle(Theme.accent) }
                            }
                        }
                        .foregroundStyle(.primary)
                    }
                    .onDelete { model.servers.remove(atOffsets: $0) }
                    Button("Add another computer", systemImage: "plus") { draft = Server(); saved = false }
                } header: {
                    header("Computers")
                }
            }
            Section {
                TextField("Name", text: $draft.name)
                TextField("Host, e.g. my-laptop (Tailscale) or 192.168.1.20", text: $draft.host)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().keyboardType(.URL)
                TextField("User", text: $draft.user).textInputAutocapitalization(.never).autocorrectionDisabled()
                TextField("Port", value: $draft.port, format: .number.grouping(.never)).keyboardType(.numberPad)
                TextField("Command after login", text: $draft.command)
                    .textInputAutocapitalization(.never).autocorrectionDisabled().font(.body.monospaced())
                Button(saved ? "Saved" : "Save", systemImage: saved ? "checkmark" : "square.and.arrow.down") {
                    if let i = model.servers.firstIndex(where: { $0.id == draft.id }) { model.servers[i] = draft }
                    else { model.servers.append(draft) }
                    model.currentID = draft.id
                    saved = true
                }
                .disabled(!valid || saved)
                .sensoryFeedback(.success, trigger: saved) { _, new in new }
            } header: {
                header("Computer")
            } footer: {
                Text("With Tailscale on this phone and the computer, use the computer's Tailscale name: it works at home, at work and on cellular, with no router setup. One connection carries the terminal, the screen and alerts.")
            }
            .onChange(of: draft) { _, _ in saved = false }
            Section {
                Text(SSHKeys.publicKeyLine).font(.caption2.monospaced()).textSelection(.enabled).foregroundStyle(.secondary)
                ShareLink(item: SSHKeys.publicKeyLine) { Label("Share public key", systemImage: "key") }
            } header: {
                header("This phone's key")
            } footer: {
                Text("The setup checklist adds it for you with one password sign-in. To add it by hand, put it in ~/.ssh/authorized_keys on the computer.")
            }
            Section {
                Button("Test alert on the glasses", systemImage: "bell") { model.show(alert: "Test: alerts reach your glasses") }
            } header: {
                header("Alerts")
            } footer: {
                Text("Any script on the computer can run g1-notify \"text\". Claude Code can call it when it needs you or finishes: see the iOS README.")
            }
            Section {
                Button("Forget these glasses", systemImage: "trash", role: .destructive) { model.glasses.forget() }
            }
        }
        .themed()
        .navigationTitle("Settings")
        .onAppear {
            draft = model.server ?? Server()
            saved = model.server != nil
            nearby.start()
        }
        .onDisappear { nearby.stop() }
    }
}

// MARK: - Shared styling

/// Section headers in sentence case, not iOS's default all caps.
func header(_ s: String) -> some View {
    Text(s).font(.footnote.weight(.semibold)).foregroundStyle(.secondary).textCase(nil)
}

extension View {
    /// The app's surfaces: a green-tinted off-black page.
    func themed() -> some View {
        listStyle(.insetGrouped)
            .scrollContentBackground(.hidden)
            .background(Theme.background)
    }
}
