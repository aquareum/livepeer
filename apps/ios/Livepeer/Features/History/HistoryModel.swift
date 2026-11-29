import Foundation

/// The person's conversations, newest first.
@Observable
final class HistoryModel {
    enum Phase { case loading, loaded, failed }

    private(set) var phase = Phase.loading
    private(set) var conversations: [ConversationSummary] = []
    /// Why the last delete didn't go through.
    var deleteError: String?
    private let api: API
    /// This phone's own copies, for the person and account the app is working in.
    private let chats: DeviceChats.Scope?

    init(api: API, chats: DeviceChats.Scope? = nil) {
        self.api = api
        self.chats = chats
    }

    /// The instance's conversations and this phone's together: an instance that doesn't keep chats forgets one
    /// an hour after its last message, and the phone still has it. Out of reach, the phone's are shown alone.
    func load() async {
        let onPhone = await chats?.list() ?? []
        do {
            conversations = ChatHistory.recents(fromInstance: try await api.listConversations(), fromDevice: onPhone)
            phase = .loaded
        } catch {
            if !onPhone.isEmpty {
                conversations = onPhone
                phase = .loaded
            } else if conversations.isEmpty {
                phase = .failed
            }
        }
    }

    /// Conversations whose title holds every word of the search.
    func matching(_ search: String) -> [ConversationSummary] {
        let words = search.lowercased().split(separator: " ")
        guard !words.isEmpty else { return conversations }
        return conversations.filter { summary in words.allSatisfy { summary.title.lowercased().contains($0) } }
    }

    /// Deletes a conversation. It leaves the list at once and comes back if the instance refuses.
    func delete(_ summary: ConversationSummary) async {
        let before = conversations
        conversations.removeAll { $0.id == summary.id }
        deleteError = nil
        do {
            _ = try await api.deleteConversation(id: summary.id)
            chats?.delete(summary.id)
        } catch let error as APIError where error.status == 404 {
            // The instance had already forgotten it; the phone's copy was all there was.
            chats?.delete(summary.id)
        } catch {
            conversations = before
            deleteError = "“\(summary.title)” wasn't deleted. Try again."
        }
    }
}
