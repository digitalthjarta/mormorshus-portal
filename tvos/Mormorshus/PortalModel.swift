import Foundation
import Observation

struct Message: Equatable {
    let ok: Bool
    let text: String
}

@MainActor @Observable
final class PortalModel {
    let api = PortalAPI(base: PortalAPI.apiURL)

    private(set) var status: Status?
    private(set) var connectionError: String?
    private(set) var info: [InfoSummary]?

    /// Det som håller på att ändras, så att knapparna kan visa det och inte trycks två gånger.
    private(set) var pendingPreset: String?
    private(set) var switchingClimate: Int?
    private(set) var switchingBroadband = false

    var heatMessage: Message?
    var broadbandError: String?

    var busy: Bool { pendingPreset != nil || switchingClimate != nil || switchingBroadband }

    func refresh() async {
        do {
            status = try await api.status()
            connectionError = nil
        } catch {
            connectionError = "Får ingen kontakt med huset. Är Apple TV ansluten till husets nät?"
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
            heatMessage = Message(ok: true, text: "\(preset.name) är inställt. Det kan ta en stund innan det känns.")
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
