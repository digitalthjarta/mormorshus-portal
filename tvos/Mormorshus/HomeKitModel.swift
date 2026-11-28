import Foundation
import HomeKit
import Observation
import os

/// Strömbrytare i Apple Hem som gäster får slå på och av, till exempel handdukstorken.
/// Bara tillbehören som står under HomeKitSwitches i Info.plist visas. Resten av hemmet syns inte.
/// Apple lämnar inte ut serienummer till appar, så de matchas på namnet i Hem-appen (och ev. rum).
/// Apple TV:ns Apple-ID måste vara medlem i hemmet, och appen måste ha fått lov att använda Hem.
@MainActor @Observable
final class HomeKitModel: NSObject {
    struct Switch: Identifiable {
        /// Namnet i Hem-appen.
        let id: String
        /// Namnet gästerna ser, på svenska och (om det finns) engelska.
        let nameSv: String
        let nameEn: String?
        let room: String?

        func name(_ lang: Lang) -> String { lang == .en ? nameEn ?? nameSv : nameSv }
        var isOn = false
        var available = false
    }

    private(set) var switches: [Switch]
    private(set) var switching: String?
    /// Brytaren som inte svarade senast. Vyn visar felet på rätt språk.
    private(set) var failed: Switch?

    @ObservationIgnored private var manager: HMHomeManager?
    @ObservationIgnored private var power: [String: HMCharacteristic] = [:]
    @ObservationIgnored private let mock = UserDefaults.standard.bool(forKey: "HomeKitMock")
    @ObservationIgnored private let log = Logger(subsystem: "se.digitalthjarta.mormorshus.tv", category: "HomeKit")

    override init() {
        let config = Bundle.main.object(forInfoDictionaryKey: "HomeKitSwitches") as? [[String: String]] ?? []
        switches = config.compactMap { d in
            guard let accessory = d["accessory"] else { return nil }
            return Switch(id: accessory, nameSv: d["name"] ?? accessory, nameEn: d["name_en"], room: d["room"])
        }
        super.init()
        if mock {
            // För simulatorn, som saknar Apple Hem: -HomeKitMock YES
            for i in switches.indices { switches[i].available = true }
        } else if !switches.isEmpty {
            let m = HMHomeManager()
            m.delegate = self
            manager = m
        }
    }

    /// Läser av lägena på nytt, till exempel när appen kommer tillbaka från bakgrunden.
    func refresh() async {
        for (id, c) in power {
            do {
                try await done { c.readValue(completionHandler: $0) }
                update(id, c)
            } catch {
                setAvailable(id, false)
            }
        }
    }

    func toggle(_ s: Switch) async {
        guard switching == nil, s.available else { return }
        switching = s.id
        failed = nil
        defer { switching = nil }
        if mock {
            try? await Task.sleep(for: .seconds(1))
            if let i = switches.firstIndex(where: { $0.id == s.id }) { switches[i].isOn.toggle() }
            return
        }
        guard let c = power[s.id] else { return }
        do {
            try await done { c.writeValue(!s.isOn, completionHandler: $0) }
            update(s.id, c)
        } catch {
            log.error("Kunde inte ändra \(s.id, privacy: .public): \(error.localizedDescription, privacy: .public)")
            failed = s
        }
    }

    // MARK: - Hitta tillbehören

    private func scan() async {
        guard let manager else { return }
        var found: Set<String> = []
        for home in manager.homes {
            for accessory in home.accessories {
                // Syns i Xcodes konsol, så att man ser vad tillbehören heter.
                log.info("Hem \(home.name, privacy: .public): \(accessory.name, privacy: .public) i \(accessory.room?.name ?? "-", privacy: .public), \(accessory.manufacturer ?? "-", privacy: .public)")
                guard let c = powerState(of: accessory),
                      let s = switches.first(where: { matches($0, accessory, c) }),
                      !found.contains(s.id) else { continue }
                found.insert(s.id)
                power[s.id] = c
                accessory.delegate = self
                c.enableNotification(true) { _ in }
            }
        }
        for s in switches where !found.contains(s.id) {
            log.notice("Hittar inget tillbehör som heter \(s.id, privacy: .public) i Apple Hem")
            setAvailable(s.id, false)
        }
        await refresh()
    }

    private func matches(_ s: Switch, _ accessory: HMAccessory, _ c: HMCharacteristic) -> Bool {
        func same(_ a: String?, _ b: String) -> Bool {
            a?.compare(b, options: [.caseInsensitive, .diacriticInsensitive]) == .orderedSame
        }
        guard same(accessory.name, s.id) || same(c.service?.name, s.id) else { return false }
        return s.room.map { same(accessory.room?.name, $0) } ?? true
    }

    /// Första på/av-egenskapen, oavsett om tillbehöret visas som strömbrytare, uttag eller lampa.
    private func powerState(of accessory: HMAccessory) -> HMCharacteristic? {
        for service in accessory.services where service.serviceType != HMServiceTypeAccessoryInformation {
            if let c = service.characteristics.first(where: { $0.characteristicType == HMCharacteristicTypePowerState }) {
                return c
            }
        }
        return nil
    }

    private func update(_ id: String, _ c: HMCharacteristic) {
        guard let i = switches.firstIndex(where: { $0.id == id }) else { return }
        switches[i].isOn = (c.value as? NSNumber)?.boolValue ?? false
        switches[i].available = c.service?.accessory?.isReachable ?? false
    }

    private func setAvailable(_ id: String, _ available: Bool) {
        guard let i = switches.firstIndex(where: { $0.id == id }) else { return }
        switches[i].available = available
    }

    private func done(_ body: (@escaping @Sendable (Error?) -> Void) -> Void) async throws {
        try await withCheckedThrowingContinuation { (cont: CheckedContinuation<Void, Error>) in
            body { error in
                if let error { cont.resume(throwing: error) } else { cont.resume() }
            }
        }
    }
}

// HomeKit anropar sina delegater på huvudtråden.
extension HomeKitModel: @preconcurrency HMHomeManagerDelegate {
    func homeManagerDidUpdateHomes(_ manager: HMHomeManager) {
        Task { await scan() }
    }

    func homeManager(_ manager: HMHomeManager, didUpdate status: HMHomeManagerAuthorizationStatus) {
        if !status.contains(.authorized) {
            log.notice("Appen har inte fått använda Apple Hem")
            for s in switches { setAvailable(s.id, false) }
        }
    }
}

extension HomeKitModel: @preconcurrency HMAccessoryDelegate {
    func accessory(_ accessory: HMAccessory, service: HMService, didUpdateValueFor characteristic: HMCharacteristic) {
        guard let id = power.first(where: { $0.value === characteristic })?.key else { return }
        update(id, characteristic)
    }

    func accessoryDidUpdateReachability(_ accessory: HMAccessory) {
        for (id, c) in power where c.service?.accessory === accessory { update(id, c) }
    }
}
