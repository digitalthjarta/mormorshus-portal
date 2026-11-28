import SwiftUI

struct BroadbandView: View {
    @Environment(PortalModel.self) private var model
    @State private var confirm = false

    var body: some View {
        Page { status in
            if let status {
                if let bb = status.broadband {
                    content(bb)
                } else {
                    Text("Bredbandsstyrning är inte inställd.").font(.title3)
                }
            }
        }
    }

    @ViewBuilder
    private func content(_ bb: Status.Broadband) -> some View {
        VStack(alignment: .leading, spacing: 30) {
            HStack(spacing: 30) {
                Image(systemName: "wifi")
                    .font(.system(size: 56))
                    .frame(width: 110, height: 110)
                    .background((bb.on ? Palette.green : Color.secondary).opacity(0.3), in: .circle)
                VStack(alignment: .leading, spacing: 6) {
                    Text(!bb.available ? "Status saknas" : bb.on ? "Snabbt bredband" : "Långsamt bredband")
                        .font(.title2.bold())
                    Text(bb.on ? "100/100 Mbit/s" : "5/5 Mbit/s, räcker för mejl och nyheter")
                        .foregroundStyle(.secondary)
                }
            }

            if bb.on, let end = bb.endDate {
                Text("Slås av automatiskt \(longDate(end)).").font(.title3)
            }

            if let days = bb.daysLeft {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text("Dagar kvar i år")
                        Spacer()
                        Text("\(days) av \(bb.totalDays)").bold().monospacedDigit()
                    }
                    ProgressView(value: Double(max(0, min(days, bb.totalDays))), total: Double(max(bb.totalDays, 1)))
                        .tint(bb.warn ? Palette.warn : Palette.green)
                }
                .frame(maxWidth: 900)
            }

            if bb.warn {
                Label("Få dagar kvar. Slå av när ni inte behöver det.", systemImage: "exclamationmark.triangle.fill")
                    .foregroundStyle(Palette.warn)
            }

            Button {
                confirm = true
            } label: {
                HStack {
                    if model.switchingBroadband { ProgressView() }
                    Text(bb.on ? "Slå av snabbt bredband" : "Slå på snabbt bredband").font(.title3.bold())
                }
                .padding(.horizontal, 30)
            }
            .disabled(model.busy || !bb.available)

            if let e = model.broadbandError { Toast(message: Message(ok: false, text: e)) }

            Text("Det tar oftast någon minut innan den nya hastigheten märks.").foregroundStyle(.secondary)
        }
        .alert(bb.on ? "Slå av snabbt bredband?" : "Slå på snabbt bredband?", isPresented: $confirm) {
            Button(bb.on ? "Ja, slå av" : "Ja, slå på") {
                Task { await model.setBroadband(on: !bb.on) }
            }
            Button("Avbryt", role: .cancel) {}
        } message: {
            Text(bb.on ? "Hastigheten går ner till 5/5 Mbit/s direkt." : "Snabbt bredband slås på. Varje dag räknas av från årets dagar.")
        }
    }
}
