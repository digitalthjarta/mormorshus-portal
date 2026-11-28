import SwiftUI
import CoreImage.CIFilterBuiltins

/// tvOS har ingen webbläsare, så infosidorna öppnas i mobilen via en QR-kod.
/// Markerar man en sida i listan pekar koden direkt på den.
struct InfoView: View {
    @Environment(PortalModel.self) private var model
    @FocusState private var focused: String?
    /// Slug för den markerade sidan. Titeln slås upp i model.info, så att den följer språket.
    @State private var slug: String?
    private var selected: InfoSummary? { model.info?.first { $0.slug == slug } }

    var body: some View {
        Page(needsStatus: false) { _ in
            HStack(alignment: .top, spacing: 80) {
                list
                qr
            }
        }
        .task { await model.loadInfo() }
        .onChange(of: focused) { _, slug in
            if let new = slug { self.slug = new }
        }
    }

    private var url: URL {
        // Webben använder hash-routing: #/info och #/info/<slug>.
        var s = PortalAPI.publicURL.absoluteString
        if !s.hasSuffix("/") { s += "/" }
        return URL(string: s + "#/info" + (selected.map { "/\($0.slug)" } ?? ""))!
    }

    private var list: some View {
        VStack(alignment: .leading, spacing: 20) {
            Text(model.t("Info om huset", "About the house")).font(.title2.bold())
            if let items = model.info {
                ForEach(items) { i in
                    Button {
                        slug = i.slug
                    } label: {
                        HStack(spacing: 24) {
                            Image(systemName: symbol(i.icon)).font(.title2).frame(width: 50)
                            VStack(alignment: .leading, spacing: 4) {
                                Text(i.title).font(.headline)
                                if let s = i.summary { Text(s).font(.callout).foregroundStyle(.secondary).lineLimit(1) }
                            }
                            Spacer()
                        }
                        .padding(.horizontal, 24).padding(.vertical, 14)
                    }
                    .focused($focused, equals: i.slug)
                }
            } else {
                ProgressView()
            }
        }
        .frame(maxWidth: 820)
        .focusSection()
    }

    private var qr: some View {
        VStack(spacing: 16) {
            QRCode(text: url.absoluteString)
                .frame(width: 420, height: 420)
                .padding(24)
                .background(.white, in: .rect(cornerRadius: 24))
            Text(selected?.title ?? model.t("Alla infosidor", "All info pages")).font(.title3.bold())
            Text(model.t("Skanna med mobilen på husets wifi", "Scan with your phone on the house wifi")).foregroundStyle(.secondary)
            Text(url.absoluteString).font(.caption).foregroundStyle(.secondary)
        }
        .frame(maxWidth: .infinity)
    }
}

struct QRCode: View {
    let text: String

    var body: some View {
        if let img = Self.make(text) {
            Image(decorative: img, scale: 1).interpolation(.none).resizable().scaledToFit()
        } else {
            Image(systemName: "qrcode").resizable().scaledToFit()
        }
    }

    private static let context = CIContext()

    static func make(_ text: String) -> CGImage? {
        let f = CIFilter.qrCodeGenerator()
        f.message = Data(text.utf8)
        f.correctionLevel = "M"
        guard let out = f.outputImage else { return nil }
        return context.createCGImage(out, from: out.extent)
    }
}
