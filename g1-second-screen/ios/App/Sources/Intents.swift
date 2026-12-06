import AppIntents

/// Shortcuts, Siri and the Action button: put text on the glasses, switch what they show, pause them,
/// zoom the laptop screen, without opening the app.
struct ShowOnGlassesIntent: AppIntent {
    static let title: LocalizedStringResource = "Show on Glasses"
    @Parameter(title: "Text") var text: String

    @MainActor
    func perform() async throws -> some IntentResult {
        AppModel.shared.showText(text)
        return .result()
    }
}

struct NextSourceIntent: AppIntent {
    static let title: LocalizedStringResource = "Next Glasses Screen"

    @MainActor
    func perform() async throws -> some IntentResult {
        AppModel.shared.next()
        return .result()
    }
}

enum GlassesScreen: String, AppEnum {
    case dashboard, terminal, screen, reader, code, notes
    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Glasses Screen"
    static let caseDisplayRepresentations: [GlassesScreen: DisplayRepresentation] = [
        .dashboard: "Status", .terminal: "Terminal", .screen: "Laptop screen",
        .reader: "Reader", .code: "Code timer", .notes: "Notes",
    ]
    var kind: AppModel.Kind {
        switch self {
        case .dashboard: .dashboard
        case .terminal: .terminal
        case .screen: .screen
        case .reader: .reader
        case .code: .code
        case .notes: .notes
        }
    }
}

struct ShowScreenIntent: AppIntent {
    static let title: LocalizedStringResource = "Show Screen on Glasses"
    @Parameter(title: "Screen") var screen: GlassesScreen

    @MainActor
    func perform() async throws -> some IntentResult {
        AppModel.shared.kind = screen.kind
        AppModel.shared.glasses.paused = false
        return .result()
    }
}

struct ZoomLaptopIntent: AppIntent {
    static let title: LocalizedStringResource = "Zoom Laptop Screen on Glasses"

    @MainActor
    func perform() async throws -> some IntentResult {
        AppModel.shared.kind = .screen
        AppModel.shared.screen.stepZoom(1)
        return .result()
    }
}

struct GlassesShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: PauseGlassesIntent(), phrases: ["Pause \(.applicationName)", "Resume \(.applicationName)"],
                    shortTitle: "Pause Glasses", systemImageName: "pause.circle")
        AppShortcut(intent: ShowScreenIntent(), phrases: ["Show \(\.$screen) on \(.applicationName)"],
                    shortTitle: "Show Screen", systemImageName: "eyeglasses")
        AppShortcut(intent: NextSourceIntent(), phrases: ["Next screen on \(.applicationName)"],
                    shortTitle: "Next Screen", systemImageName: "arrow.right.circle")
        AppShortcut(intent: ZoomLaptopIntent(), phrases: ["Zoom \(.applicationName)"],
                    shortTitle: "Zoom Laptop", systemImageName: "plus.magnifyingglass")
        AppShortcut(intent: ShowOnGlassesIntent(), phrases: ["Show text on \(.applicationName)"],
                    shortTitle: "Show Text", systemImageName: "text.bubble")
    }
}
