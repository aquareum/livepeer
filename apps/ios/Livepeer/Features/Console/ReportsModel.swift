import SwiftUI

/// One report in the queue: of a shared character, or of something made here, which may be a reply in a chat.
enum Report: Equatable {
    case character(CharacterReport)
    case result(ReportedResult)

    var id: String {
        switch self {
        case .character(let report): report.id
        case .result(let report): report.id
        }
    }

    var reason: ReportReason {
        switch self {
        case .character(let report): report.reason
        case .result(let report): report.reason
        }
    }

    var note: String? {
        switch self {
        case .character(let report): report.note
        case .result(let report): report.note
        }
    }

    var createdAt: String {
        switch self {
        case .character(let report): report.createdAt
        case .result(let report): report.createdAt
        }
    }

    var open: Bool {
        switch self {
        case .character(let report): report.state == .open
        case .result(let report): report.state == .open
        }
    }

    /// Whether it was decided by taking the thing away.
    var takenAway: Bool {
        switch self {
        case .character(let report): report.state == .hidden
        case .result(let report): report.state == .removed
        }
    }

    /// What was reported, as the row and the page call it.
    var name: String {
        switch self {
        case .character(let report): report.characterName
        case .result(let report): report.name
        }
    }

    /// What is behind it: a character's author, or how it was made. Never who reported it.
    var origin: String {
        switch self {
        case .character(let report): "by\u{00A0}\(report.author)"
        case .result(let report) where report.isReply: "in a chat"
        case .result(let report): report.app.map { "made with \(ConsoleFormat.name(ofApp: $0))" } ?? "made here"
        }
    }

    /// Where it stands, in words.
    var word: String {
        switch self {
        case .character(let report): report.state.word
        case .result(let report):
            switch report.state {
            case .open: "Waiting"
            case .dismissed: report.isReply ? "Closed" : "Left as it is"
            case .removed: "Deleted"
            case .unknown: "Decided"
            }
        }
    }

    /// The same report once it has been decided this way, before the queue is read again.
    func decided(_ outcome: ReportsModel.Outcome) -> Report {
        switch self {
        case .character(var report):
            report.state = outcome == .dismissed ? .dismissed : .hidden
            return .character(report)
        case .result(var report):
            report.state = outcome == .dismissed ? .dismissed : .removed
            // Once it is decided there is nothing of it to see, here or on the instance.
            report.there = false
            report.prompt = nil
            report.reply = nil
            report.image = nil
            report.video = nil
            report.audio = nil
            return .result(report)
        }
    }
}

extension ReportedResult {
    var isReply: Bool { kind == .reply }

    /// Whether there is a file to show, which is asked for only when someone chooses to see it.
    var hasFile: Bool { image != nil || video != nil || audio != nil }

    var name: String {
        switch kind {
        case .image: "Picture"
        case .video: "Video"
        case .audio: "Audio clip"
        case .reply: "Reply"
        case .unknown: "Result"
        }
    }

    var thing: String { name.lowercased() }
}

/// Reports of characters, of what was made here and of replies: the ones waiting for a decision, then the ones
/// already decided.
@Observable
final class ReportsModel {
    /// What an operator can decide about a report.
    enum Outcome: String {
        /// It stays as it is.
        case dismissed
        /// The character comes off the instance for everyone.
        case hidden
        /// The result is deleted from the library it is in.
        case removed

        /// The words beside the face or fingerprint prompt: the same as the tray's.
        func prompt(for report: Report) -> String {
            switch report {
            case .character: return self == .dismissed ? "Keep \(report.name) up" : "Take \(report.name) down"
            case .result(let result):
                if self != .dismissed { return "Delete this \(result.thing)" }
                return result.isReply || !result.there ? "Close this report" : "Leave this \(result.thing)"
            }
        }
    }

    /// One thing an operator can decide, with what its tray says will happen.
    struct Choice: Equatable {
        let outcome: Outcome
        let action: String
        let title: String
        let message: String
        var destructive = false
    }

    enum Phase: Equatable { case loading, loaded, failed(String) }

    private(set) var reports: [Report] = []
    private(set) var phase = Phase.loading
    /// Counts confirmed changes, for the one haptic each gets.
    private(set) var changes = 0
    private let read: () async throws -> [Report]
    private let resolve: (Report, Outcome) async throws -> Void
    private let file: (String) async throws -> String

    init(
        read: @escaping () async throws -> [Report],
        resolve: @escaping (Report, Outcome) async throws -> Void,
        file: @escaping (String) async throws -> String = { _ in throw URLError(.fileDoesNotExist) }
    ) {
        self.read = read
        self.resolve = resolve
        self.file = file
    }

    /// Open reports, oldest first: the one that has waited longest is at the top of the queue.
    var waiting: [Report] {
        reports.filter { $0.open }.sorted { $0.createdAt < $1.createdAt }
    }

    /// Decided reports, newest first.
    var decided: [Report] {
        reports.filter { !$0.open }.sorted { $0.createdAt > $1.createdAt }
    }

    func report(_ id: String) -> Report? { reports.first { $0.id == id } }

    func load() async {
        do {
            reports = try await read()
            phase = .loaded
        } catch is CancellationError {
            return
        } catch {
            if let refusal = error as? APIError, refusal.status == 401 { return }
            if reports.isEmpty { phase = .failed((error as? APIError)?.message ?? "The reports didn't load. Check your connection.") }
        }
    }

    /// Where a reported file can be read for the next few minutes. Nil when it can't be had.
    func open(_ id: String) async -> String? { try? await file(id) }

    /// Decides a report. The list changes only once the instance has answered: the report as decided, then the
    /// queue read again, since taking something away closes its other open reports too. Nil when done;
    /// otherwise why not.
    func decide(_ report: Report, _ outcome: Outcome, instance: String) async throws -> String? {
        do {
            try await resolve(report, outcome)
            if let index = reports.firstIndex(where: { $0.id == report.id }) { reports[index] = reports[index].decided(outcome) }
            changes += 1
            await load()
            return nil
        } catch is CancellationError {
            throw CancellationError()
        } catch {
            return ConsoleSession.changeMessage(for: error, instance: instance)
        }
    }

    /// What can be decided about a report now. A reply, or a result that is gone, leaves nothing to delete.
    static func choices(for report: Report, instance: String) -> [Choice] {
        switch report {
        case .character:
            return [
                Choice(outcome: .dismissed, action: "Keep it up", title: "Keep \(report.name) up?", message: "It stays on \(instance) for everyone, and this report is closed."),
                Choice(outcome: .hidden, action: "Take it down", title: "Take \(report.name) down?", message: "No one on \(instance) will see it again, and its other open reports close. Its author keeps their other characters.", destructive: true),
            ]
        case .result(let result) where result.isReply:
            return [Choice(outcome: .dismissed, action: "Close the report", title: "Close this report?", message: "The reply stays in the chat it was given in. Its words are erased from the report.")]
        case .result(let result) where !result.there:
            return [Choice(outcome: .dismissed, action: "Close the report", title: "Close this report?", message: "There is nothing left to open or delete.")]
        case .result(let result):
            return [
                Choice(outcome: .dismissed, action: "Leave it", title: "Leave this \(result.thing)?", message: "It stays in the library it is in, and this report is closed. You can't open it again."),
                Choice(outcome: .removed, action: "Delete it", title: "Delete this \(result.thing)?", message: "It goes from the library it was made in, for everyone who uses that library, and can't be brought back. Its other open reports close.", destructive: true),
            ]
        }
    }
}

extension CharacterReportState {
    /// A decision in words.
    var word: String {
        switch self {
        case .open: "Waiting"
        case .dismissed: "Kept up"
        case .hidden: "Taken down"
        case .unknown: "Decided"
        }
    }
}
