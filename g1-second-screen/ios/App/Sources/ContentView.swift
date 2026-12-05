import SwiftUI

struct ContentView: View {
    @EnvironmentObject var model: AppModel
    @EnvironmentObject var glasses: Glasses

    var body: some View {
        TabView {
            NavigationStack { home }.tabItem { Label("Glasses", systemImage: "eyeglasses") }
            NavigationStack { TerminalPanel(terminal: model.terminal) }.tabItem { Label("Terminal", systemImage: "terminal") }
            NavigationStack { CodePanel(code: model.code) }.tabItem { Label("Code", systemImage: "heart.text.square") }
            NavigationStack { SettingsPanel() }.tabItem { Label("Settings", systemImage: "gear") }
        }
        .tint(.green)
    }

    private var home: some View {
        Form {
            Section {
                HStack {
                    Text(statusText).foregroundStyle(statusColor)
                    Spacer()
                    if glasses.status == .ready {
                        Button("Disconnect", role: .destructive) { glasses.disconnect() }
                    } else {
                        Button("Connect") { glasses.connect() }.disabled(glasses.status == .connecting)
                    }
                }
                if let l = glasses.battery[0], let r = glasses.battery[1] { Text("Battery: left \(l)%, right \(r)%") }
            } footer: {
                Text("First time: put the glasses in the open charging case, then Connect and accept iOS's pairing request.")
            }
            Section("Showing") {
                Picker("Source", selection: $model.kind) {
                    ForEach(AppModel.Kind.allCases) { Label($0.rawValue, systemImage: $0.symbol).tag($0) }
                }
                .pickerStyle(.inline)
                .labelsHidden()
            }
            Section("Display") {
                LabeledContent("Brightness") { Slider(value: $glasses.brightness, in: 0...42, step: 1) }
                Toggle("Only when I look up", isOn: $glasses.lookUp)
                if glasses.lookUp { Stepper("Look-up angle: \(glasses.lookUpAngle)°", value: $glasses.lookUpAngle, in: 5...40) }
                Toggle("Title cards when switching", isOn: $model.transitions)
            }
            ScreenSettings(screen: model.screen)
            Section("Notes") {
                NotesEditor(notes: model.notes)
            }
        }
        .navigationTitle("G1 Second Screen")
    }

    private var statusText: String {
        switch glasses.status {
        case .idle: "Not connected"
        case .connecting: "Connecting…"
        case .ready: "Connected"
        case .failed(let e): e
        }
    }

    private var statusColor: Color {
        switch glasses.status {
        case .ready: .green
        case .failed: .red
        default: .secondary
        }
    }
}

struct NotesEditor: View {
    let notes: NotesSource
    @State private var text = ""

    var body: some View {
        TextEditor(text: $text).frame(minHeight: 120).font(.body.monospaced())
        Button("Show on glasses") { AppModel.shared.showText(text) }
            .onAppear { text = notes.text }
    }
}

struct TerminalPanel: View {
    @ObservedObject var terminal: TerminalSource
    @EnvironmentObject var model: AppModel
    @State private var line = ""
    @FocusState private var focused: Bool

    private let keys: [(String, [UInt8])] = [("esc", [27]), ("tab", [9]), ("^C", [3]), ("^D", [4]),
                                             ("↑", [27, 91, 65]), ("↓", [27, 91, 66]), ("←", [27, 91, 68]),
                                             ("→", [27, 91, 67]), ("⇧⇥", [27, 91, 90])]

    var body: some View {
        Form {
            Section {
                Text(terminal.state).font(.caption.monospaced())
                if let s = model.servers.first {
                    Button("Connect to \(s.name)") { terminal.connect(s); model.kind = .terminal }
                } else {
                    Text("Add a computer in Settings first.")
                }
            }
            Section("Type") {
                TextField("command, then return", text: $line)
                    .font(.body.monospaced())
                    .textInputAutocapitalization(.never)
                    .autocorrectionDisabled()
                    .focused($focused)
                    .onSubmit { terminal.send(line + "\r"); line = ""; focused = true }
                ScrollView(.horizontal) {
                    HStack {
                        ForEach(keys, id: \.0) { k in Button(k.0) { terminal.send(bytes: k.1) }.buttonStyle(.bordered) }
                    }
                }
            }
        }
        .navigationTitle("Terminal")
    }
}

struct CodePanel: View {
    let code: CodeSource
    @EnvironmentObject var model: AppModel
    @State private var kg = 20.0
    @State private var log = ""

    var body: some View {
        Form {
            Section {
                Stepper("Weight: \(kg.formatted()) kg", value: $kg, in: 1...120, step: 1)
                    .onChange(of: kg) { _, v in code.kg = v }
                Button("Start code on glasses") { code.kg = kg; code.start(); model.kind = .code }
                Button("End and show log") { code.end(); log = code.transcript }
            } footer: {
                Text("Simulation and teaching only. Doses follow the CloseDose PALS simulator; confirm with your institution's resources. TouchBar: tap check · double epi · triple shock.")
            }
            if !log.isEmpty {
                Section("Log") {
                    Text(log).font(.caption.monospaced()).textSelection(.enabled)
                    ShareLink(item: log)
                }
            }
        }
        .navigationTitle("Code timer")
    }
}

struct SettingsPanel: View {
    @EnvironmentObject var model: AppModel
    @State private var draft = Server()

    var body: some View {
        Form {
            Section("Computer (SSH)") {
                TextField("Name", text: $draft.name)
                TextField("Host or IP", text: $draft.host).textInputAutocapitalization(.never)
                TextField("User", text: $draft.user).textInputAutocapitalization(.never)
                TextField("Port", value: $draft.port, format: .number)
                TextField("Command after login", text: $draft.command).textInputAutocapitalization(.never)
                Button("Save") { model.servers = [draft] }
            }
            Section {
                Text(SSHKeys.publicKeyLine).font(.caption2.monospaced()).textSelection(.enabled)
                ShareLink(item: SSHKeys.publicKeyLine) { Label("Share public key", systemImage: "key") }
            } header: {
                Text("This phone's key")
            } footer: {
                Text("Add it to ~/.ssh/authorized_keys on the computer. For the laptop screen, also install server/g1-screen there.")
            }
            Section {
                Button("Forget these glasses", role: .destructive) { model.glasses.forget() }
            }
        }
        .navigationTitle("Settings")
        .onAppear { draft = model.servers.first ?? Server() }
    }
}

struct ScreenSettings: View {
    @ObservedObject var screen: ScreenSource
    @State private var window = ""

    var body: some View {
        Section {
            Picker("Laptop screen", selection: $screen.live) {
                Text("Live").tag(true)
                Text("Detail").tag(false)
            }
            .pickerStyle(.segmented)
            Toggle("Fit the whole desktop", isOn: $screen.fit)
            TextField("Window (empty: follow the mouse)", text: $window)
                .disabled(screen.fit)
                .textInputAutocapitalization(.never)
                .onSubmit { screen.window = window }
                .onAppear { window = screen.window }
        } header: {
            Text("Laptop screen")
        } footer: {
            Text("Live is 1-bit at up to 20 fps; Detail is 16 greys at a few fps. Window \"iPhone Mirroring\" shows your iPhone through a Mac. Fit shows everything at once, but small text is hard to read: Detail helps.")
        }
    }
}
