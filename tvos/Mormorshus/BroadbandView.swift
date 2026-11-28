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
                    Text(model.t("Bredbandsstyrning är inte inställd.", "Broadband control is not set up.")).font(.title3)
                }
            }
        }
    }

    @ViewBuilder
    private func content(_ bb: Status.Broadband) -> some View {
        let t = model.t
        VStack(alignment: .leading, spacing: 30) {
            HStack(spacing: 30) {
                Image(systemName: "wifi")
                    .font(.system(size: 56))
                    .frame(width: 110, height: 110)
                    .background((bb.on ? Palette.green : Color.secondary).opacity(0.3), in: .circle)
                VStack(alignment: .leading, spacing: 6) {
                    Text(!bb.available ? t("Status saknas", "Status unknown")
                         : bb.on ? t("Snabbt bredband", "Fast broadband") : t("Långsamt bredband", "Slow broadband"))
                        .font(.title2.bold())
                    Text(bb.on ? "100/100 Mbit/s" : t("5/5 Mbit/s, räcker för mejl och nyheter", "5/5 Mbit/s, enough for email and news"))
                        .foregroundStyle(.secondary)
                }
            }

            if bb.on, let end = bb.endDate {
                let date = longDate(end, model.lang)
                Text(t("Slås av automatiskt \(date).", "Turns off automatically on \(date).")).font(.title3)
            }

            if let days = bb.daysLeft {
                VStack(alignment: .leading, spacing: 12) {
                    HStack {
                        Text(t("Dagar kvar i år", "Days left this year"))
                        Spacer()
                        Text(t("\(days) av \(bb.totalDays)", "\(days) of \(bb.totalDays)")).bold().monospacedDigit()
                    }
                    ProgressView(value: Double(max(0, min(days, bb.totalDays))), total: Double(max(bb.totalDays, 1)))
                        .tint(bb.warn ? Palette.warn : Palette.green)
                }
                .frame(maxWidth: 900)
            }

            if bb.warn {
                Label(t("Få dagar kvar. Slå av när ni inte behöver det.", "Few days left. Turn it off when you don't need it."), systemImage: "exclamationmark.triangle.fill")
                    .foregroundStyle(Palette.warn)
            }

            Button {
                confirm = true
            } label: {
                HStack {
                    if model.switchingBroadband { ProgressView() }
                    Text(bb.on ? t("Slå av snabbt bredband", "Turn off fast broadband") : t("Slå på snabbt bredband", "Turn on fast broadband"))
                        .font(.title3.bold())
                }
                .padding(.horizontal, 30)
            }
            .disabled(model.busy || !bb.available)

            if let e = model.broadbandError { Toast(message: Message(ok: false, text: e)) }

            Text(t("Det tar oftast någon minut innan den nya hastigheten märks.",
                   "It usually takes a minute or so before the new speed kicks in.")).foregroundStyle(.secondary)
        }
        .alert(bb.on ? t("Slå av snabbt bredband?", "Turn off fast broadband?") : t("Slå på snabbt bredband?", "Turn on fast broadband?"),
               isPresented: $confirm) {
            Button(bb.on ? t("Ja, slå av", "Yes, turn off") : t("Ja, slå på", "Yes, turn on")) {
                Task { await model.setBroadband(on: !bb.on) }
            }
            Button(t("Avbryt", "Cancel"), role: .cancel) {}
        } message: {
            Text(bb.on ? t("Hastigheten går ner till 5/5 Mbit/s direkt.", "The speed drops to 5/5 Mbit/s right away.")
                       : t("Snabbt bredband slås på. Varje dag räknas av från årets dagar.",
                           "Fast broadband is turned on. Each day counts against this year's days."))
        }
    }
}
