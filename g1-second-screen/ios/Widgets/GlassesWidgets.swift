import ActivityKit
import AppIntents
import SwiftUI
import WidgetKit

@main
struct GlassesWidgets: WidgetBundle {
    var body: some Widget { GlassesLiveActivity() }
}

private let accent = Color(red: 0.44, green: 0.82, blue: 0.60)

/// Lock Screen and Dynamic Island: what the glasses show, and a pause button.
struct GlassesLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: GlassesActivity.self) { ctx in
            HStack(spacing: 14) {
                Image(systemName: ctx.state.paused ? "eye.slash" : ctx.state.symbol)
                    .font(.title2).foregroundStyle(accent).frame(width: 34)
                VStack(alignment: .leading, spacing: 2) {
                    Text(ctx.state.paused ? "Glasses paused" : ctx.state.screen).font(.headline)
                    Text(detail(ctx.state)).font(.caption).foregroundStyle(.secondary)
                }
                Spacer()
                pause(ctx.state)
            }
            .padding(16)
            .activityBackgroundTint(Color(red: 0.043, green: 0.058, blue: 0.051))
            .activitySystemActionForegroundColor(accent)
        } dynamicIsland: { ctx in
            DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    Image(systemName: ctx.state.symbol).font(.title2).foregroundStyle(accent).padding(.leading, 4)
                }
                DynamicIslandExpandedRegion(.center) {
                    Text(ctx.state.paused ? "Glasses paused" : ctx.state.screen).font(.headline)
                }
                DynamicIslandExpandedRegion(.trailing) { pause(ctx.state) }
                DynamicIslandExpandedRegion(.bottom) {
                    Text(detail(ctx.state)).font(.caption).foregroundStyle(.secondary)
                }
            } compactLeading: {
                Image(systemName: "eyeglasses").foregroundStyle(accent)
            } compactTrailing: {
                Image(systemName: ctx.state.paused ? "pause.fill" : ctx.state.symbol).foregroundStyle(accent)
            } minimal: {
                Image(systemName: "eyeglasses").foregroundStyle(accent)
            }
        }
    }

    private func detail(_ s: GlassesActivity.ContentState) -> String {
        [s.computer, s.battery.map { "\($0)%" }].compactMap { $0 }.joined(separator: " · ")
    }

    private func pause(_ s: GlassesActivity.ContentState) -> some View {
        Button(intent: PauseGlassesIntent()) {
            Image(systemName: s.paused ? "play.fill" : "pause.fill").font(.title3)
        }
        .buttonStyle(.bordered)
        .tint(accent)
        .accessibilityLabel(s.paused ? "Resume glasses" : "Pause glasses")
    }
}
