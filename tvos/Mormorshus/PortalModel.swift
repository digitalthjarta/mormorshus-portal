import Foundation
import Observation

struct Message: Equatable {
    let ok: Bool
    let text: String
}

@MainActor @Observable
final class PortalModel {
    private(set) var api = PortalAPI(base: PortalAPI.apiURL)

    /// Byts med knappen i sidhuvudet och sparas, så att appen startar på samma språk nästa gång.
    var lang: Lang = UserDefaults.standard.string(forKey: "lang").flatMap(Lang.init) ?? .system {
        didSet {
            guard lang != oldValue else { return }
            UserDefaults.standard.set(lang.rawValue, forKey: "lang")
            api.lang = lang
            heatMessage = nil
            broadbandError = nil
            // Texterna från portal.yaml och infosidorna hämtas på nytt på det nya språket.
            Task {
                await refresh()
                if info != nil { await loadInfo() }
            }
        }
    }

    func t(_ sv: String, _ en: String) -> String { lang.t(sv, en) }

    private(set) var status: Status?
    private(set) var connectionError: String?
    private(set) var info: [InfoSummary]?

    /// Det som håller på att ändras, så att knapparna kan visa det och inte trycks två gånger.
    private(set) var pendingPreset: String?
    private(set) var switchingClimate: Int?
    private(set) var switchingBroadband = false

    var heatMessage: Message?
    var broadbandError: String?

    init() {
        api.lang = lang
    }

    var busy: Bool { pendingPreset != nil || switchingClimate != nil || switchingBroadband }

    func refresh() async {
        do {
            status = try await api.status()
            connectionError = nil
        } catch {
            connectionError = t("Får ingen kontakt med huset. Är Apple TV ansluten till husets nät?",
                                "Can't reach the house. Is the Apple TV connected to the house network?")
        }
    }

    func loadInfo() async {
        info = (try? await api.info()) ?? info ?? []
    }

    /// Hämtar status var 15:e sekund så länge uppgiften lever (avbryts när appen går i bakgrunden).
    func poll() async {
        while !Task.isCancelled {
            await refresh()
            try? await Task.sleep(for: .seconds(15))
        }
    }

    func choose(_ preset: Status.Preset) async {
        guard !busy else { return }
        pendingPreset = preset.id
        heatMessage = nil
        do {
            try await api.preset(preset.id)
            heatMessage = Message(ok: true, text: t("\(preset.name) är inställt. Det kan ta en stund innan det känns.",
                                                   "\(preset.name) is set. It may take a while before you notice."))
        } catch {
            heatMessage = Message(ok: false, text: error.localizedDescription)
        }
        await refresh()
        pendingPreset = nil
    }

    func toggle(_ c: Status.Climate) async {
        guard !busy, c.available else { return }
        switchingClimate = c.id
        heatMessage = nil
        do {
            try await api.climate(c.id, on: !c.isOn)
        } catch {
            heatMessage = Message(ok: false, text: "\(c.name): \(error.localizedDescription)")
        }
        await refresh()
        switchingClimate = nil
    }

    func setBroadband(on: Bool) async {
        guard !busy else { return }
        switchingBroadband = true
        broadbandError = nil
        do {
            try await api.broadband(on: on)
        } catch {
            broadbandError = error.localizedDescription
        }
        await refresh()
        switchingBroadband = false
    }
}
