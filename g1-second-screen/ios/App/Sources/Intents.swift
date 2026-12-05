import AppIntents

/// Shortcuts and Siri: "Show on glasses" puts any text (a clipboard, a note, a calendar entry) on the
/// G1, so any automation can feed them.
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

struct GlassesShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(intent: ShowOnGlassesIntent(), phrases: ["Show on \(.applicationName)"],
                    shortTitle: "Show on Glasses", systemImageName: "eyeglasses")
        AppShortcut(intent: NextSourceIntent(), phrases: ["Next screen on \(.applicationName)"],
                    shortTitle: "Next Screen", systemImageName: "arrow.right.circle")
    }
}
