import Foundation

// Speglar Status i app/web/src/api.ts.
struct Status: Decodable, Sendable {
    struct Preset: Decodable, Sendable, Identifiable {
        let id: String
        let name: String
        let description: String?
        let icon: String?
    }

    struct Climate: Decodable, Sendable, Identifiable {
        let id: Int
        let name: String
        let available: Bool
        let mode: String?
        let current: Double?
        let target: Double?

        var isOn: Bool { available && mode != "off" }
    }

    struct Sensor: Decodable, Sendable {
        let name: String
        let value: String?
        let unit: String?
    }

    struct Broadband: Decodable, Sendable {
        let available: Bool
        let on: Bool
        let daysLeft: Int?
        let totalDays: Int
        let endDate: String?
        let warn: Bool
    }

    let house: String
    let season: String
    let seasonAuto: Bool
    let activePreset: String?
    let presets: [Preset]
    let climate: [Climate]
    let sensors: [Sensor]
    let broadband: Broadband?
}

struct InfoSummary: Decodable, Sendable, Identifiable {
    let slug: String
    let title: String
    let summary: String?
    let icon: String?
    var id: String { slug }
}

struct APIError: LocalizedError {
    let message: String
    var errorDescription: String? { message }
}

/// Pratar med portalens API. Ingen token: portalen nås bara från husets nät
/// och kan bara göra det som står i content/portal.yaml.
struct PortalAPI: Sendable {
    let base: URL
    /// Språket för texterna från portal.yaml och felmeddelandena.
    var lang: Lang = .sv

    /// Adressen QR-koderna pekar på (alltid den riktiga, även i simulatorn).
    static let publicURL: URL = {
        let s = Bundle.main.object(forInfoDictionaryKey: "PortalURL") as? String ?? "http://portal.mormorshus"
        return URL(string: s) ?? URL(string: "http://portal.mormorshus")!
    }()

    /// Adressen appen anropar. Kan bytas med startargumentet `-PortalURL http://…`.
    static let apiURL: URL = {
        if let s = UserDefaults.standard.string(forKey: "PortalURL"), let u = URL(string: s) { return u }
        #if targetEnvironment(simulator)
        return URL(string: "http://localhost:8080")!
        #else
        return publicURL
        #endif
    }()

    private static let session: URLSession = {
        let c = URLSessionConfiguration.ephemeral
        c.timeoutIntervalForRequest = 15
        c.requestCachePolicy = .reloadIgnoringLocalCacheData
        return URLSession(configuration: c)
    }()
    private var session: URLSession { Self.session }

    func status() async throws -> Status { try await get("api/status") }
    func info() async throws -> [InfoSummary] { try await get("api/info") }
    func preset(_ id: String) async throws { try await post("api/preset/\(id)", body: [String: Bool]()) }
    func climate(_ id: Int, on: Bool) async throws { try await post("api/climate/\(id)", body: ["on": on]) }
    func broadband(on: Bool) async throws { try await post("api/broadband", body: ["on": on]) }

    private func url(_ path: String) -> URL {
        base.appending(path: path).appending(queryItems: [URLQueryItem(name: "lang", value: lang.rawValue)])
    }

    private func get<T: Decodable>(_ path: String) async throws -> T {
        let (data, res) = try await session.data(from: url(path))
        guard (res as? HTTPURLResponse)?.statusCode == 200 else {
            let code = (res as? HTTPURLResponse)?.statusCode ?? 0
            throw APIError(message: lang.t("Kunde inte hämta (\(code))", "Could not load (\(code))"))
        }
        return try JSONDecoder().decode(T.self, from: data)
    }

    private func post(_ path: String, body: [String: Bool]) async throws {
        var req = URLRequest(url: url(path))
        req.httpMethod = "POST"
        req.setValue("application/json", forHTTPHeaderField: "Content-Type")
        req.httpBody = try JSONEncoder().encode(body)
        let (data, res) = try await session.data(for: req)
        let code = (res as? HTTPURLResponse)?.statusCode ?? 0
        guard (200..<300).contains(code) else {
            struct Body: Decodable { let error: String?; let errors: [String]? }
            let b = try? JSONDecoder().decode(Body.self, from: data)
            if let e = b?.error { throw APIError(message: e) }
            if b?.errors?.isEmpty == false {
                throw APIError(message: lang.t("Alla enheter svarade inte. Försök igen om en stund.",
                                               "Not all devices responded. Please try again in a moment."))
            }
            throw APIError(message: lang.t("Fel (\(code))", "Error (\(code))"))
        }
    }
}
