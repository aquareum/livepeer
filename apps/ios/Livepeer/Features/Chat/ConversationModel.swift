import SwiftUI

/// One conversation, kept current while the agent works.
@Observable
final class ConversationModel {
    let id: String
    /// Nil until the first read when opened from the history.
    private(set) var conversation: Conversation? {
        didSet { if oldValue == nil, let conversation { draft = carriedOn(conversation) } }
    }
    private(set) var generations: [String: Generation] = [:]
    /// How each capability reads where it did a piece of work, keyed by app.
    private(set) var labels: [String: String] = [:]
    private(set) var sending = false
    var sendError: String?
    /// Set when the conversation can't be read at all.
    private(set) var loadFailed = false
    /// Set when the conversation is neither on the instance nor on this phone, with whether the instance keeps chats.
    private(set) var nowhere: Nowhere?
    var draft = Draft()
    /// The person's shape and length. A composer they haven't moved off the old ones follows a change.
    var defaults = ComposerDefaults() {
        didSet { draft.take(defaults, replacing: oldValue) }
    }
    private let api: API
    /// This phone's own copies, for the person and account the app is working in. Nil for a guest.
    private let chats: DeviceChats.Scope?
    private var readFromPhone = false
    private var lastKept: KeptChat?
    /// Shots the instance no longer knows, so a conversation opened from the phone doesn't wait on them.
    private var lostGenerations: Set<String> = []

    struct Nowhere: Equatable { let instanceKeepsChats: Bool }

    init(api: API, id: String, conversation: Conversation?, chats: DeviceChats.Scope? = nil) {
        self.api = api
        self.chats = chats
        self.id = id
        self.conversation = conversation
        if let conversation { draft = carriedOn(conversation) }
    }

    var messages: [Message] { conversation?.messages ?? [] }

    /// A conversation carries on as it was: the same model runs the agent, and a cast character stays cast
    /// so the next message can direct them further.
    private func carriedOn(_ conversation: Conversation) -> Draft {
        var draft = Draft(startingFrom: defaults)
        guard case .user(let last) = conversation.messages.last(where: { if case .user = $0 { true } else { false } }) else { return draft }
        draft.cast = last.cast
        draft.model = last.agentModel
        return draft
    }

    /// True while there is something to wait for: a turn in progress or a shot still rendering.
    var working: Bool {
        messages.contains { if case .agent(let turn) = $0 { turn.state == .working } else { false } } || !pendingGenerations.isEmpty
    }

    private var generationIds: [String] {
        messages.flatMap { if case .agent(let turn) = $0 { turn.generationIds } else { [String]() } }
    }

    private var pendingGenerations: [String] {
        generationIds.filter { id in
            guard !lostGenerations.contains(id) else { return false }
            guard let state = generations[id]?.state else { return true }
            // One that has ended is not waited on again.
            return state == .queued || state == .running
        }
    }

    /// Cancels a shot that is still waiting. One a runner took in the meantime is read again, and shows as being made.
    func cancel(_ generation: Generation) async {
        do {
            generations[generation.id] = try await api.cancelGeneration(id: generation.id)
            keepOnPhone()
        } catch let refused as APIError where refused.code == "already_started" {
            if let fresh = try? await api.getGeneration(id: generation.id) { generations[fresh.id] = fresh }
        } catch {
            // Still waiting as far as anyone knows: the tile keeps its Cancel.
        }
    }

    /// Follows the conversation until nothing is in progress: quick at first, then backing off, as a
    /// long render doesn't need watching closely. Ends when the task is cancelled, which the view does
    /// when it disappears or the app leaves the foreground.
    func follow() async {
        if labels.isEmpty, let all = try? await api.listCapabilityLabels() {
            labels = Dictionary(all.map { ($0.app, $0.work) }, uniquingKeysWith: { first, _ in first })
        }
        readPhoneCopy()
        let started = ContinuousClock.now
        var ended = generations.values.filter { $0.state == .failed || $0.state == .succeeded }.map(\.id)
        while !Task.isCancelled {
            await refresh(also: ended)
            ended = []
            guard working, !loadFailed, nowhere == nil else { return }
            let elapsed = ContinuousClock.now - started
            let pause: Duration = elapsed < .seconds(10) ? .milliseconds(700) : elapsed < .seconds(30) ? .milliseconds(1500) : elapsed < .seconds(90) ? .seconds(3) : .seconds(5)
            try? await Task.sleep(for: pause)
        }
    }

    /// The phone's copy is read before anything is asked of the instance: what is kept here must never be
    /// written over by a thinner copy, and a conversation the instance has forgotten opens from here alone.
    private func readPhoneCopy() {
        guard !readFromPhone else { return }
        readFromPhone = true
        guard let kept = chats?.read(id) else { return }
        lastKept = kept
        conversation = conversation.map { ChatHistory.merge(local: kept.conversation, fromInstance: $0) } ?? kept.conversation
        generations.merge(kept.generations) { current, _ in current }
    }

    /// `also` names shots the phone kept as ended, asked about once as the conversation opens. What the phone
    /// kept may be behind what the instance knows: a cost settled or given back, or the address a video plays
    /// from, which copies kept before videos could be played don't have. What the instance no longer has stays
    /// as it was kept.
    private func refresh(also ended: [String] = []) async {
        do {
            let fresh = try await api.getConversation(id: id)
            conversation = conversation.map { ChatHistory.merge(local: $0, fromInstance: fresh) } ?? fresh
            loadFailed = false
            nowhere = nil
        } catch let error as APIError where error.status == 404 {
            // Forgotten by the instance. With a copy here it carries on from the phone; the next message brings
            // it back. With none, it is nowhere, and the screen says which kind of nowhere.
            if conversation == nil {
                nowhere = Nowhere(instanceKeepsChats: (try? await api.getPrivacy())?.retainsChats ?? false)
                return
            }
        } catch let error as APIError where error.isSignedOut {
            loadFailed = true
            return
        } catch {
            if conversation == nil { loadFailed = true }
            return // A dropped poll is retried on the next turn of the loop.
        }
        await withTaskGroup(of: (String, Result<Generation, Error>).self) { group in
            for id in pendingGenerations + ended {
                group.addTask { [api] in
                    do { return (id, .success(try await api.getGeneration(id: id))) } catch { return (id, .failure(error)) }
                }
            }
            for await (id, result) in group {
                switch result {
                case .success(let generation): generations[generation.id] = generation
                case .failure(let error as APIError) where error.status == 404: lostGenerations.insert(id)
                case .failure: break
                }
            }
        }
        keepOnPhone()
    }

    /// Keeps what is on screen once the agent has finished its turn; nothing is kept while it is still deciding.
    private func keepOnPhone() {
        guard let chats, let conversation, conversation.messages.allSatisfy(\.isFinished) else { return }
        let chat = KeptChat(conversation: conversation, generations: generations.filter { $0.value.state == .succeeded || $0.value.state == .failed })
        guard chat != lastKept else { return }
        chats.keep(chat.conversation, generations: chat.generations)
        lastKept = chat
    }

    func send() async {
        guard draft.canSend, !sending else { return }
        sending = true
        sendError = nil
        defer { sending = false }
        do {
            // What was said so far goes with every message: the instance reads it only if it has forgotten the rest.
            let history = conversation.map { ChatHistory.json(ChatHistory.history(of: $0)) }
            let fresh = try await api.sendMessage(id: id, text: draft.text, app: draft.app, aspect: draft.isVideo ? draft.aspect : nil, durationSeconds: draft.isVideo ? draft.durationSeconds : nil, attachmentIds: draft.attachments.isEmpty ? nil : draft.attachments.map(\.id), agentModel: draft.model, characterSlug: draft.cast?.slug, history: history)
            conversation = conversation.map { ChatHistory.merge(local: $0, fromInstance: fresh) } ?? fresh
            draft = draft.carriedOn(from: defaults)
        } catch {
            sendError = "That message didn’t send. Try again."
        }
    }
}
