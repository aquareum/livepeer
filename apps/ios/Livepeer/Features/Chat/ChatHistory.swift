import Foundation

/// The rules for a conversation that lives in two places: on the instance for a while, and on this phone.
/// They are the web's (`packages/user-app/src/chat/chat-history.ts`), so a conversation reads the same on both.
enum ChatHistory {
    /// The most of a conversation a message carries: more than the agent reads, few enough to stay small.
    static let entries = 16
    static let entryCharacters = 2000

    /// One message as a device keeps it for the instance: who said it and the words.
    struct Entry: Equatable {
        let id: String
        let role: String
        let text: String
        let createdAt: String
    }

    /// What was said so far, to send with a message. The instance reads it only when it no longer has the
    /// conversation, so the agent carries on from where the person left it.
    static func history(of conversation: Conversation) -> [Entry] {
        let said: [Entry] = conversation.messages.compactMap { message in
            switch message {
            case .user(let sent):
                sent.text.isEmpty ? nil : Entry(id: sent.id, role: "user", text: String(sent.text.prefix(entryCharacters)), createdAt: sent.createdAt)
            case .agent(let turn):
                turn.state == .done ? turn.text.flatMap { $0.isEmpty ? nil : Entry(id: turn.id, role: "agent", text: String($0.prefix(entryCharacters)), createdAt: turn.createdAt) } : nil
            }
        }
        return Array(said.suffix(entries))
    }

    /// The history as the API takes it.
    static func json(_ entries: [Entry]) -> JSONValue {
        .array(entries.map { .object(["id": .string($0.id), "role": .string($0.role), "text": .string($0.text), "created_at": .string($0.createdAt)]) })
    }

    /// The conversation as the instance sent it back, keeping this phone's own copy of every message it
    /// already had and that is finished: an instance that carried on from the history knows only the words of
    /// those, not their steps and what they made.
    static func merge(local: Conversation, fromInstance: Conversation) -> Conversation {
        let kept = Dictionary(local.messages.filter(\.isFinished).map { ($0.id, $0) }, uniquingKeysWith: { first, _ in first })
        var merged = fromInstance
        if !local.title.isEmpty { merged.title = local.title }
        merged.messages = fromInstance.messages.map { kept[$0.id] ?? $0 }
        return merged
    }

    /// The instance's conversations and this phone's as one list, newest first, each once.
    static func recents(fromInstance: [ConversationSummary], fromDevice: [ConversationSummary]) -> [ConversationSummary] {
        var byId: [String: ConversationSummary] = [:]
        for entry in fromDevice + fromInstance {
            if let known = byId[entry.id], known.updatedAt >= entry.updatedAt { continue }
            byId[entry.id] = entry
        }
        return byId.values.sorted { $0.updatedAt > $1.updatedAt }
    }
}

extension Message {
    /// Nothing more will come of it: what a person said, or a turn the agent has finished.
    var isFinished: Bool {
        switch self {
        case .user: true
        case .agent(let turn): turn.state == .done
        }
    }
}
