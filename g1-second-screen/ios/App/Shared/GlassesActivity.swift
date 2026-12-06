import ActivityKit
import AppIntents

/// The Live Activity's data, shared by the app and the widget extension.
struct GlassesActivity: ActivityAttributes {
    struct ContentState: Codable, Hashable {
        var screen: String      // what the glasses show, e.g. "Laptop screen"
        var symbol: String      // its SF Symbol
        var paused: Bool
        var computer: String?
        var battery: Int?       // the lower arm, %
    }
}

/// Pause or resume what the glasses show: the Live Activity's button, Siri and the Action button.
/// A LiveActivityIntent runs in the app's process, where `GlassesActions` is connected to the glasses.
struct PauseGlassesIntent: LiveActivityIntent {
    static let title: LocalizedStringResource = "Pause or Resume Glasses"
    static let description = IntentDescription("Hides or shows what's on the glasses.")

    func perform() async throws -> some IntentResult {
        await MainActor.run { GlassesActions.togglePause() }
        return .result()
    }
}

@MainActor
enum GlassesActions {
    static var togglePause: () -> Void = {}
}
