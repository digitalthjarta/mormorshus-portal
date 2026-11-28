import SwiftUI

enum Palette {
    static let green = Color(red: 0.31, green: 0.60, blue: 0.32)
    static let red = Color(red: 0.70, green: 0.19, blue: 0.16)
    static let cool = Color(red: 0.25, green: 0.55, blue: 0.85)
    static let warn = Color(red: 0.90, green: 0.55, blue: 0.10)
}

/// Ikonnamnen i portal.yaml och infosidorna, som SF Symbols.
func symbol(_ name: String?) -> String {
    switch name {
    case "power": "power"
    case "snow": "snowflake"
    case "home": "house.fill"
    case "sun": "sun.max.fill"
    case "flame": "flame.fill"
    case "wifi": "wifi"
    case "dishes": "dishwasher.fill"
    case "washer": "washer.fill"
    case "bike": "bicycle"
    case "recycle": "arrow.3.trianglepath"
    case "key": "key.fill"
    case "alert": "exclamationmark.triangle.fill"
    default: "info.circle.fill"
    }
}

func fmt(_ n: Double?, digits: Int = 1) -> String {
    guard let n else { return "–" }
    return n.formatted(.number.precision(.fractionLength(0...digits)).locale(Locale(identifier: "sv_SE")))
}

func longDate(_ iso: String?) -> String {
    guard let iso, let d = try? Date("\(iso)T12:00:00Z", strategy: .iso8601) else { return "" }
    return d.formatted(.dateTime.weekday(.wide).day().month(.wide).locale(Locale(identifier: "sv_SE")))
}

let modeLabel: [String: String] = [
    "heat": "Värme", "cool": "Kyla", "off": "Av", "on": "På", "auto": "Auto",
    "heat_cool": "Auto", "dry": "Avfuktning", "fan_only": "Fläkt",
]

/// Sidhuvud med husets namn och sensorerna (Inne, Ute, Havet).
struct Header: View {
    let status: Status?

    var body: some View {
        HStack(alignment: .firstTextBaseline, spacing: 40) {
            Text(status?.house ?? "Mormorshus").font(.largeTitle.bold())
            Spacer()
            ForEach(status?.sensors ?? [], id: \.name) { s in
                HStack(spacing: 10) {
                    Text(s.name).foregroundStyle(.secondary)
                    Text(sensorValue(s)).monospacedDigit().bold()
                }
                .font(.title3)
            }
        }
    }

    private func sensorValue(_ s: Status.Sensor) -> String {
        guard let v = s.value else { return "–" }
        let n = Double(v).map { fmt($0) } ?? v
        return s.unit == "°C" ? "\(n)°" : "\(n) \(s.unit ?? "")"
    }
}

/// Gemensam ram för flikarna: sidhuvud, fel om huset inte svarar, och innehållet.
struct Page<Content: View>: View {
    @Environment(PortalModel.self) private var model
    var needsStatus = true
    @ViewBuilder let content: (Status?) -> Content

    var body: some View {
        ScrollView {
            VStack(alignment: .leading, spacing: 30) {
                Header(status: model.status)
                if let e = model.connectionError {
                    Toast(message: Message(ok: false, text: e))
                }
                if needsStatus && model.status == nil && model.connectionError == nil {
                    ProgressView().frame(maxWidth: .infinity)
                } else {
                    content(model.status)
                }
            }
            .padding(.horizontal, 80)
            .padding(.vertical, 40)
        }
    }
}

struct Toast: View {
    let message: Message

    var body: some View {
        Label(message.text, systemImage: message.ok ? "checkmark.circle.fill" : "exclamationmark.triangle.fill")
            .font(.title3)
            .padding(.horizontal, 30)
            .padding(.vertical, 18)
            .background((message.ok ? Palette.green : Palette.red).opacity(0.25), in: .rect(cornerRadius: 16))
    }
}
