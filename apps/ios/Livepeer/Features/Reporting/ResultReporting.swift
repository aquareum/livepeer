import SwiftUI

/// Something made here that the person can report: a library item, and what it is.
struct Reportable: Identifiable, Hashable {
    /// The library item's id.
    let id: String
    let kind: MediaKind

    /// A finished job, once what it made is in the library.
    init?(_ generation: Generation?) {
        guard let generation, generation.state == .succeeded, let id = generation.mediaId else { return nil }
        self.id = id
        kind = generation.request.kind
    }

    /// A library item. What someone added themselves wasn't made here, so it can't be reported.
    init?(_ item: MediaItem) {
        guard item.source != .upload else { return nil }
        id = item.id
        kind = item.kind
    }

    var title: String { "Report this \(thing)" }

    var thing: String {
        switch kind {
        case .image: "picture"
        case .video: "video"
        case .audio: "audio clip"
        case .unknown: "result"
        }
    }
}

/// How something made here is reported to the people who run the instance.
struct ResultReporting {
    let api: API
    let instanceName: String

    /// Sends a report. True once it's received.
    func report(_ result: Reportable, reason: ReportReason, note: String) async -> Bool {
        let note = note.trimmed
        return (try? await api.reportResult(id: result.id, reason: reason.rawValue, note: note.isEmpty ? nil : note)) != nil
    }

    /// What a person is told before they report something of their own: a result is private until they do.
    func note(for result: Reportable) -> String {
        "The people who run \(instanceName) will be able to open this \(result.thing) and read the words it was made from, until they've decided. Your name isn't shown."
    }

    var thanks: String { "Thanks. The people who run \(instanceName) will look at it. It stays in your library unless you or they delete it." }
}

/// The report tray's contents for something made here, under its `title`.
struct ResultReportForm: View {
    let result: Reportable
    let reporting: ResultReporting
    let close: () -> Void

    var body: some View {
        ReportForm(note: reporting.note(for: result), thanks: reporting.thanks, send: { await reporting.report(result, reason: $0, note: $1) }, close: close)
    }
}

extension EnvironmentValues {
    /// Nil for a guest, who has nobody to report as. The tabs set it.
    @Entry var resultReporting: ResultReporting?
}
