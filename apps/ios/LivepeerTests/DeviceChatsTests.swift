import Foundation
import Testing
@testable import Livepeer

/// Conversations kept on the phone: the web's merge rules, and the store they are kept in.
@MainActor
struct DeviceChatsTests {
    private func fixture<T: Decodable>(_ name: String, as type: T.Type) throws -> T {
        let fixtures = URL(filePath: #filePath).deletingLastPathComponent().appending(path: "../../../docs/mobile/fixtures").standardizedFileURL
        return try JSONDecoder().decode(type, from: Data(contentsOf: fixtures.appending(path: "\(name).json")))
    }

    private func store() -> DeviceChats {
        DeviceChats(root: FileManager.default.temporaryDirectory.appending(path: "chats-\(UUID().uuidString)", directoryHint: .isDirectory))
    }

    @Test func historyCarriesWhatWasSaidAndOnlyFinishedTurns() throws {
        let done = try fixture("get_conversation_done", as: Conversation.self)
        let entries = ChatHistory.history(of: done)
        #expect(entries.first?.role == "user")
        #expect(entries.count <= ChatHistory.entries)
        #expect(entries.allSatisfy { !$0.text.isEmpty && $0.text.count <= ChatHistory.entryCharacters })

        let working = try fixture("get_conversation_working", as: Conversation.self)
        #expect(ChatHistory.history(of: working).allSatisfy { $0.role == "user" })
        guard case .array(let sent) = ChatHistory.json(entries), case .object(let first) = sent.first else {
            Issue.record("The history is a list of objects")
            return
        }
        #expect(Set(first.keys) == ["id", "role", "text", "created_at"])
    }

    @Test func thePhoneKeepsItsOwnCopyOfFinishedTurns() throws {
        let local = try fixture("get_conversation_done", as: Conversation.self)
        // An instance that carried on from the history knows the words of earlier turns and nothing else.
        var thin = local
        thin.title = "Conversation"
        thin.messages = local.messages.map { message in
            guard case .agent(var turn) = message else { return message }
            turn.steps = []
            turn.generationIds = []
            return .agent(turn)
        }
        let merged = ChatHistory.merge(local: local, fromInstance: thin)
        #expect(merged.messages == local.messages)
        #expect(merged.title == local.title)

        // A turn still being worked on is the instance's to tell.
        let working = try fixture("get_conversation_working", as: Conversation.self)
        #expect(ChatHistory.merge(local: working, fromInstance: working).messages == working.messages)
    }

    @Test func recentsListEachConversationOnceNewestFirst() {
        let instance = [ConversationSummary(id: "a", title: "A", updatedAt: "2026-11-28T10:00:00.000Z"), ConversationSummary(id: "b", title: "B", updatedAt: "2026-11-28T12:00:00.000Z")]
        let phone = [ConversationSummary(id: "a", title: "A, here", updatedAt: "2026-11-28T11:00:00.000Z"), ConversationSummary(id: "c", title: "C", updatedAt: "2026-11-27T09:00:00.000Z")]
        let recents = ChatHistory.recents(fromInstance: instance, fromDevice: phone)
        #expect(recents.map(\.id) == ["b", "a", "c"])
        #expect(recents[1].title == "A, here")
    }

    @Test func aConversationIsKeptPerAccountAndGoesWhenForgotten() async throws {
        let chats = store()
        defer { chats.removeAll() }
        let conversation = try fixture("get_conversation_done", as: Conversation.self)
        let generation = try fixture("get_generation", as: Generation.self)
        let personal = chats.scope(person: "usr_1", account: "personal")
        let workspace = chats.scope(person: "usr_1", account: "wsp_1")

        personal.keep(conversation, generations: [generation.id: generation])
        #expect(personal.read(conversation.id)?.conversation == conversation)
        #expect(await personal.list().map(\.id) == [conversation.id])
        #expect(workspace.read(conversation.id) == nil)
        #expect(await workspace.list().isEmpty)
        #expect(chats.scope(person: "usr_2", account: "personal").read(conversation.id) == nil)

        personal.delete(conversation.id)
        #expect(personal.read(conversation.id) == nil)

        workspace.keep(conversation, generations: [:])
        chats.removeAll()
        #expect(workspace.read(conversation.id) == nil)
    }

    @Test func onlyFinishedGenerationsAreKept() throws {
        let chats = store()
        defer { chats.removeAll() }
        let conversation = try fixture("get_conversation_done", as: Conversation.self)
        var rendering = try fixture("get_generation", as: Generation.self)
        rendering.state = .running
        let scope = chats.scope(person: "usr_1", account: "personal")
        scope.keep(conversation, generations: [rendering.id: rendering])
        #expect(scope.read(conversation.id)?.generations.isEmpty == true)
    }

    @Test func aTileIsCalledWhatItHolds() throws {
        var video = try fixture("get_generation", as: Generation.self)
        video.state = .succeeded
        var picture = video
        picture.request.kind = .image
        #expect(GenerationTile.spokenLabel(for: nil) == "Queued")
        #expect(GenerationTile.spokenLabel(for: picture) == "Picture: \(picture.request.prompt)")
        picture.state = .failed
        #expect(GenerationTile.spokenLabel(for: picture) == "This picture didn't render")
        picture.state = .running
        picture.progress = 0.4
        #expect(GenerationTile.spokenLabel(for: picture) == "Picture, rendering, 40 percent")
        #expect(GenerationTile.spokenLabel(for: video) == "Shot: \(video.request.prompt)")
    }
}
