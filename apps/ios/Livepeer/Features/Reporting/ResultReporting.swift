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

/// One of the agent's replies, with the message it answers.
struct ReplyToReport: Identifiable, Hashable {
    static let title = "Report this reply"

    let conversationId: String
    let messageId: String
    let text: String
    let asked: String?

    var id: String { messageId }

    /// Nil while the reply is being written, or when it says nothing.
    init?(_ turn: AgentMessage, in conversation: Conversation?) {
        guard let conversation, turn.state == .done, let text = turn.text, !text.trimmed.isEmpty else { return nil }
        conversationId = conversation.id
        messageId = turn.id
        self.text = text
        var asked: String?
        for message in conversation.messages {
            if case .agent(let other) = message, other.id == turn.id { break }
            if case .user(let sent) = message { asked = sent.text }
        }
        self.asked = asked
    }
}

/// How something made here is reported to the people who run the instance.
struct ResultReporting {
    let api: API
    let instanceName: String

    /// Sends a report. Nil once it's received, or what the person is told instead.
    func report(_ result: Reportable, reason: ReportReason, note: String) async -> String? {
        let note = note.trimmed
        return await failure { _ = try await api.reportResult(id: result.id, reason: reason.rawValue, note: note.isEmpty ? nil : note) }
    }

    /// Sends a report of a reply, with its words: the instance may no longer have the chat. Nil once it's received, or what the person is told instead.
    func report(_ reply: ReplyToReport, reason: ReportReason, note: String) async -> String? {
        let note = note.trimmed
        return await failure { _ = try await api.reportReply(id: reply.conversationId, messageId: reply.messageId, reason: reason.rawValue, note: note.isEmpty ? nil : note, text: reply.text, asked: reply.asked) }
    }

    private func failure(_ send: () async throws -> Void) async -> String? {
        do {
            try await send()
            return nil
        } catch let refused as APIError where refused.status == 409 {
            // A rule turned it away, and the instance says which.
            return refused.message
        } catch {
            return ReportForm.didntSend
        }
    }

    var replyNote: String { "The people who run \(instanceName) will be able to read this reply and the message it answers, until they've decided. Your name isn't shown." }
    var replyThanks: String { "Thanks. The people who run \(instanceName) will look at it. It stays in this chat unless you delete the chat." }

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

/// The report tray's contents for one of the agent's replies.
struct ReplyReportForm: View {
    let reply: ReplyToReport
    let reporting: ResultReporting
    let close: () -> Void

    var body: some View {
        ReportForm(note: reporting.replyNote, thanks: reporting.replyThanks, send: { await reporting.report(reply, reason: $0, note: $1) }, close: close)
    }
}

extension EnvironmentValues {
    /// Nil for a guest, who has nobody to report as. The tabs set it.
    @Entry var resultReporting: ResultReporting?
}
