import SwiftUI

/// Svenska eller engelska. Väljs med knappen i sidhuvudet och sparas mellan starterna.
/// Texterna står parvis där de används: model.t("Värme", "Heating").
enum Lang: String, Sendable {
    case sv, en

    /// Svenska om Apple TV:n är inställd på svenska, annars engelska.
    static var system: Lang { Locale.preferredLanguages.first?.hasPrefix("sv") == true ? .sv : .en }

    var locale: Locale { Locale(identifier: self == .sv ? "sv_SE" : "en_GB") }
    var other: Lang { self == .sv ? .en : .sv }
    func t(_ sv: String, _ en: String) -> String { self == .sv ? sv : en }
}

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

func fmt(_ n: Double?, digits: Int = 1, _ lang: Lang) -> String {
    guard let n else { return "–" }
    return n.formatted(.number.precision(.fractionLength(0...digits)).locale(lang.locale))
}

func longDate(_ iso: String?, _ lang: Lang) -> String {
    guard let iso, let d = try? Date("\(iso)T12:00:00Z", strategy: .iso8601) else { return "" }
    return d.formatted(.dateTime.weekday(.wide).day().month(.wide).locale(lang.locale))
}

func modeLabel(_ mode: String, _ lang: Lang) -> String {
    switch mode {
    case "heat": lang.t("Värme", "Heat")
    case "cool": lang.t("Kyla", "Cool")
    case "off": lang.t("Av", "Off")
    case "on": lang.t("På", "On")
    case "auto", "heat_cool": "Auto"
    case "dry": lang.t("Avfuktning", "Dry")
    case "fan_only": lang.t("Fläkt", "Fan")
    default: mode
    }
}

/// Sidhuvud med husets namn, sensorerna (Inne, Ute, Havet) och knappen som byter språk.
struct Header: View {
    @Environment(PortalModel.self) private var model
    let status: Status?

    var body: some View {
        HStack(alignment: .center, spacing: 32) {
            Text(status?.house ?? "Mormorshus").font(.largeTitle.bold()).lineLimit(1).fixedSize()
            Spacer()
            ForEach(status?.sensors ?? [], id: \.name) { s in
                HStack(spacing: 10) {
                    Text(s.name).foregroundStyle(.secondary)
                    Text(sensorValue(s)).monospacedDigit().bold()
                }
                .font(.title3)
                .lineLimit(1)
                .fixedSize()
            }
            // Visas på det andra språket, så att den går att hitta för den som inte kan det här.
            Button {
                model.lang = model.lang.other
            } label: {
                Label(model.lang == .sv ? "English" : "Svenska", systemImage: "globe")
                    .font(.callout.bold())
                    .lineLimit(1)
                    .fixedSize()
            }
        }
        // Hela raden fångar fokus, så att man hamnar på språkknappen på väg ner från flikarna.
        .focusSection()
    }

    private func sensorValue(_ s: Status.Sensor) -> String {
        guard let v = s.value else { return "–" }
        let n = Double(v).map { fmt($0, model.lang) } ?? v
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
                    // Fullbredd, så att Ned från språkknappen alltid hittar något även när
                    // det som går att markera står till vänster (Bredband, Info).
                    VStack(alignment: .leading, spacing: 30) {
                        content(model.status)
                    }
                    .frame(maxWidth: .infinity, alignment: .leading)
                    .focusSection()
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
