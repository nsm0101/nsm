import SwiftUI

@main
struct G1App: App {
    @StateObject private var model = AppModel.shared
    @Environment(\.scenePhase) private var phase

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(model)
                .environmentObject(model.glasses)
                .onOpenURL { url in  // g1screen://show?text=…
                    if let text = URLComponents(url: url, resolvingAgainstBaseURL: false)?
                        .queryItems?.first(where: { $0.name == "text" })?.value {
                        model.showText(text)
                    }
                }
        }
        .onChange(of: phase) { _, p in model.scene(p) }
    }
}
