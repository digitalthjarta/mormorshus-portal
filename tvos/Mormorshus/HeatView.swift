import SwiftUI

struct HeatView: View {
    @Environment(PortalModel.self) private var model
    @Environment(HomeKitModel.self) private var homeKit

    var body: some View {
        Page { status in
            if let status { content(status) }
        }
    }

    @ViewBuilder
    private func content(_ status: Status) -> some View {
        let cool = status.season == "cool"
        HStack(alignment: .firstTextBaseline) {
            Text("Välj hur varmt det ska vara. Allt ställs in på en gång.")
                .font(.title3).foregroundStyle(.secondary)
            Spacer()
            Label(cool ? "Sommar · kyla" : "Vinter · värme", systemImage: cool ? "snowflake" : "flame.fill")
                .font(.headline)
                .padding(.horizontal, 20).padding(.vertical, 10)
                .background((cool ? Palette.cool : Palette.red).opacity(0.3), in: .capsule)
        }

        HStack(spacing: 40) {
            ForEach(status.presets) { p in
                PresetCard(preset: p, active: status.activePreset == p.id, pending: model.pendingPreset == p.id) {
                    Task { await model.choose(p) }
                }
                .disabled(model.busy)
            }
        }
        .focusSection()

        if status.activePreset == nil && model.pendingPreset == nil {
            Text("Inställningarna har ändrats för hand och matchar inget av lägena.")
                .foregroundStyle(.secondary)
        }
        if let m = model.heatMessage { Toast(message: m) }

        if !status.climate.isEmpty || !homeKit.switches.isEmpty {
            Text("Just nu").font(.title2.bold()).padding(.top, 20)
            LazyVGrid(columns: [GridItem(.flexible(), spacing: 40), GridItem(.flexible(), spacing: 40)], spacing: 30) {
                ForEach(status.climate) { c in
                    ClimateRow(climate: c, season: status.season, busy: model.switchingClimate == c.id) {
                        Task { await model.toggle(c) }
                    }
                    .disabled(!c.available || model.busy)
                }
                // Strömbrytare som styrs direkt via Apple Hem, inte via portalen.
                ForEach(homeKit.switches) { s in
                    SwitchRow(name: s.name, available: s.available, isOn: s.isOn, busy: homeKit.switching == s.id) {
                        Task { await homeKit.toggle(s) }
                    } detail: {
                        EmptyView()
                    }
                    .disabled(!s.available || homeKit.switching != nil)
                }
            }
            .focusSection()
            if let m = homeKit.message { Toast(message: m) }
            Text("Tryck på en rad för att slå på eller av just den.").foregroundStyle(.secondary)
        }
    }
}

private struct PresetCard: View {
    let preset: Status.Preset
    let active: Bool
    let pending: Bool
    let action: () -> Void

    var body: some View {
        Button(action: action) {
            VStack(alignment: .leading, spacing: 14) {
                HStack {
                    if pending {
                        ProgressView()
                    } else {
                        Image(systemName: symbol(preset.icon)).font(.system(size: 48))
                    }
                    Spacer()
                    if active {
                        Label("Aktivt", systemImage: "checkmark")
                            .font(.caption.bold())
                            .padding(.horizontal, 14).padding(.vertical, 6)
                            .background(Palette.green, in: .capsule)
                            .foregroundStyle(.white)
                    }
                }
                .frame(height: 60)
                Text(preset.name).font(.title2.bold())
                if let d = preset.description {
                    Text(d).font(.callout).foregroundStyle(.secondary).lineLimit(2)
                }
            }
            .padding(30)
            .frame(maxWidth: .infinity, minHeight: 200, alignment: .topLeading)
            .background(active ? Palette.green.opacity(0.35) : .clear)
        }
        .buttonStyle(.card)
    }
}

private struct ClimateRow: View {
    let climate: Status.Climate
    /// "heat" eller "cool". Läget visas bara när enheten går i något annat än säsongens.
    let season: String
    let busy: Bool
    let action: () -> Void

    var body: some View {
        let c = climate
        SwitchRow(name: c.name, available: c.available, isOn: c.isOn, busy: busy, action: action) {
            HStack(spacing: 12) {
                if c.current != nil { Text("\(fmt(c.current))°").monospacedDigit() }
                if c.isOn, c.target != nil { Text("→ \(fmt(c.target))°").foregroundStyle(.secondary).monospacedDigit() }
                if c.isOn, let m = c.mode, m != "on", m != season {
                    Text(modeLabel[m] ?? m).font(.caption.bold())
                        .padding(.horizontal, 12).padding(.vertical, 4)
                        .background(.secondary.opacity(0.3), in: .capsule)
                }
            }
        }
    }
}

/// En rad med namn, valfri detalj (temperaturer) och På/Av.
private struct SwitchRow<Detail: View>: View {
    let name: String
    let available: Bool
    let isOn: Bool
    let busy: Bool
    let action: () -> Void
    @ViewBuilder let detail: () -> Detail

    var body: some View {
        Button(action: action) {
            HStack(spacing: 20) {
                Text(name).font(.title3.bold()).lineLimit(1).fixedSize()
                Spacer()
                if !available {
                    Text("Ej tillgänglig").foregroundStyle(.secondary)
                } else {
                    detail().lineLimit(1).fixedSize()
                }
                Group {
                    if busy {
                        ProgressView()
                    } else {
                        Text(isOn ? "På" : "Av").font(.headline)
                            .frame(width: 80)
                            .padding(.vertical, 6)
                            .background(isOn ? Palette.green : Color.secondary.opacity(0.3), in: .capsule)
                            .foregroundStyle(isOn ? .white : .primary)
                    }
                }
                .frame(width: 90)
            }
            .padding(.horizontal, 30)
            .padding(.vertical, 24)
        }
        .buttonStyle(.card)
        .accessibilityValue(isOn ? "På" : "Av")
    }
}
