import SwiftUI

@main
struct G1App: App {
    @StateObject private var model = AppModel.shared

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
    }
}
