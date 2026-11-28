import SwiftUI

@main
struct MormorshusApp: App {
    @State private var model = PortalModel()
    @State private var homeKit = HomeKitModel()
    @Environment(\.scenePhase) private var scenePhase

    var body: some Scene {
        WindowGroup {
            ContentView()
                .environment(model)
                .environment(homeKit)
                // Hämtar status medan appen syns, och slutar när den går i bakgrunden.
                .task(id: scenePhase) {
                    if scenePhase == .active {
                        async let switches: Void = homeKit.refresh()
                        await model.poll()
                        await switches
                    }
                }
        }
    }
}
