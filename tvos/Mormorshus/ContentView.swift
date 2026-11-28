import SwiftUI

struct ContentView: View {
    var body: some View {
        TabView {
            Tab("Värme", systemImage: "flame.fill") { HeatView() }
            Tab("Bredband", systemImage: "wifi") { BroadbandView() }
            Tab("Info", systemImage: "info.circle.fill") { InfoView() }
        }
    }
}
