import SwiftUI

struct ContentView: View {
    @Environment(PortalModel.self) private var model

    var body: some View {
        TabView {
            Tab(model.t("Värme", "Heating"), systemImage: "flame.fill") { HeatView() }
            Tab(model.t("Bredband", "Broadband"), systemImage: "wifi") { BroadbandView() }
            Tab("Info", systemImage: "info.circle.fill") { InfoView() }
        }
    }
}
