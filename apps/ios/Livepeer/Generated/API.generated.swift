// Generated from docs/mobile/openapi.json by packages/mobile-codegen.
// Do not edit: change apps/web/lib/public-api/operations.ts or the API client's types and run `pnpm mobile:generate`.

import Foundation

/// One function per operation in the instance's API. The same list serves REST, MCP and the web interface.
struct API: Sendable {
    let transport: APITransport

    /// Describe this instance: its name, logo and theme, what it serves, how to sign in and its content settings.
    /// Open to guests.
    func getInstance() async throws -> InstanceDescription {
        try await transport.send("GET", "/instance", query: [:], body: nil)
    }

    /// Native apps: collect a finished sign-in with the one-time code from the sign-in callback and the PKCE verifier. Answers with a device session token, shown once.
    /// Open to guests.
    func createDeviceSession(code: String, verifier: String, platform: String, deviceName: String? = nil) async throws -> DeviceToken {
        try await transport.send("POST", "/auth/device", query: [:], body: ["code": .string(code), "verifier": .string(verifier), "platform": .string(platform), "device_name": deviceName.map { .string($0) }])
    }

    /// Native apps: sign this device out by ending the device session making the request.
    func endDeviceSession() async throws -> Deleted {
        try await transport.send("DELETE", "/auth/device", query: [:], body: nil)
    }

    /// The signed-in person: their name, email, balance, whether they run this instance and their role on its team. An app the owner runs may ask this, and an agent may not.
    func getMe() async throws -> Me {
        try await transport.send("GET", "/me", query: [:], body: nil)
    }

    /// Delete the signed-in person's account, on their own request: their phones are signed out, and their blocks and API keys forgotten. This can't be undone.
    func deleteAccount() async throws -> Deleted {
        try await transport.send("DELETE", "/me", query: [:], body: nil)
    }

    /// The workspaces the person can work in (their own first, each with their role, its balance where they may see it, and whose money it spends), which one is current, and invitations waiting, to answer with accept_invitation or decline_invitation.
    func listAccounts() async throws -> AccountList {
        try await transport.send("GET", "/accounts", query: [:], body: nil)
    }

    /// Join the workspace an invitation waiting for the person is for. A native app, or an app the owner runs, starts working in it at once. Answers with their accounts as they now stand.
    func acceptInvitation(id: String) async throws -> AccountList {
        try await transport.send("POST", "/invitations/\(APITransport.escape(id))/accept", query: [:], body: nil)
    }

    /// Decline an invitation waiting for the person. Answers with their accounts, the invitation gone.
    func declineInvitation(id: String) async throws -> AccountList {
        try await transport.send("POST", "/invitations/\(APITransport.escape(id))/decline", query: [:], body: nil)
    }

    /// From a native app or an app the owner runs: work in another of the person's workspaces. Everything the app then reads and makes is in that one.
    func switchAccount(accountId: String) async throws -> AccountList {
        try await transport.send("POST", "/accounts/current", query: [:], body: ["account_id": .string(accountId)])
    }

    /// List the phones and tablets signed in to the person's account, most recently used first.
    func listDevices() async throws -> [DeviceSession] {
        try await transport.send("GET", "/devices", query: [:], body: nil)
    }

    /// Sign one of the person's devices out. The app on it returns to signed out on its next request.
    func revokeDevice(id: String) async throws -> Deleted {
        try await transport.send("DELETE", "/devices/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// List the ways the person can sign in: their passkeys, accounts elsewhere such as Google, and a password. `readable` is false when this instance can't ask its identity provider. Adding and removing one is done on the provider's own pages.
    func listSignInMethods() async throws -> HeldSignInMethods {
        try await transport.send("GET", "/sign-in-methods", query: [:], body: nil)
    }

    /// List the browsers signed in to the person's account on the web, most recently used first.
    func listBrowserSessions() async throws -> [BrowserSession] {
        try await transport.send("GET", "/browsers", query: [:], body: nil)
    }

    /// Sign the person out of every browser but the one asking. Asked from a phone, that is every browser.
    func revokeOtherBrowserSessions() async throws -> Deleted {
        try await transport.send("DELETE", "/browsers", query: [:], body: nil)
    }

    /// Sign one of the person's browsers out. It is asked to sign in again on its next request.
    func revokeBrowserSession(id: String) async throws -> Deleted {
        try await transport.send("DELETE", "/browsers/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// List the agents the person connected by signing in, most recently used first.
    func listAgents() async throws -> [ConnectedAgent] {
        try await transport.send("GET", "/agents", query: [:], body: nil)
    }

    /// Set the most one of the person's agents may spend in a calendar month (UTC), in a day (UTC), or both. Null takes a limit away, and one left out stays as it is. With a limit it can only make things whose price is known before they start.
    func setAgentLimit(id: String, limitCredits: JSONValue? = nil, dailyLimitCredits: JSONValue? = nil) async throws -> ConnectedAgent {
        try await transport.send("PATCH", "/agents/\(APITransport.escape(id))", query: [:], body: ["limit_credits": limitCredits.map { $0 }, "daily_limit_credits": dailyLimitCredits.map { $0 }])
    }

    /// Disconnect one of the person's agents. It stops on its next request, and has to be connected again.
    func disconnectAgent(id: String) async throws -> Deleted {
        try await transport.send("DELETE", "/agents/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// From Livepeer Studio: the API keys of the account in use, what every personal key here is held to, and until when a key can be made without confirming who it is again.
    func listApiKeys() async throws -> OwnApiKeys {
        try await transport.send("GET", "/keys", query: [:], body: nil)
    }

    /// From Livepeer Studio: make an API key for the account in use. Its person has to have confirmed it is them just before (`confirm_first`). The key itself is in this answer and never again.
    func createApiKey(label: String, limitCredits: JSONValue? = nil, dailyLimitCredits: JSONValue? = nil, expiresAt: String? = nil, models: [String]? = nil) async throws -> CreatedApiKey {
        try await transport.send("POST", "/keys", query: [:], body: ["label": .string(label), "limit_credits": limitCredits.map { $0 }, "daily_limit_credits": dailyLimitCredits.map { $0 }, "expires_at": expiresAt.map { .string($0) }, "models": models.map { .array($0.map { .string($0) }) }])
    }

    /// From Livepeer Studio: hand in the code from this instance's confirmation page (`/connect/approve` with `purpose=confirm`), which its person gets by signing in again. Keys can be made for a few minutes after it.
    func confirmPerson(code: String, verifier: String) async throws -> PersonConfirmed {
        try await transport.send("POST", "/keys/confirm", query: [:], body: ["code": .string(code), "verifier": .string(verifier)])
    }

    /// From Livepeer Studio: change what one of the person's keys may spend, when it ends and which models it may run. What is left out stays as it is.
    func changeApiKey(id: String, limitCredits: JSONValue? = nil, dailyLimitCredits: JSONValue? = nil, expiresAt: String? = nil, models: [String]? = nil) async throws -> ApiKey {
        try await transport.send("PATCH", "/keys/\(APITransport.escape(id))", query: [:], body: ["limit_credits": limitCredits.map { $0 }, "daily_limit_credits": dailyLimitCredits.map { $0 }, "expires_at": expiresAt.map { .string($0) }, "models": models.map { .array($0.map { .string($0) }) }])
    }

    /// From Livepeer Studio: give one of the person's keys a new secret, which is in this answer and never again. Asks for the same confirmation as create_api_key.
    func replaceApiKey(id: String, keepOld: Bool? = nil) async throws -> CreatedApiKey {
        try await transport.send("POST", "/keys/\(APITransport.escape(id))/replace", query: [:], body: ["keep_old": keepOld.map { .bool($0) }])
    }

    /// From Livepeer Studio: stop one of the person's keys for good.
    func revokeApiKey(id: String) async throws -> ApiKey {
        try await transport.send("POST", "/keys/\(APITransport.escape(id))/revoke", query: [:], body: nil)
    }

    /// List the starting points shown on Home, each with example requests.
    /// Open to guests.
    func listPromptStarters() async throws -> [PromptStarter] {
        try await transport.send("GET", "/starters", query: [:], body: nil)
    }

    /// List the examples in the instance's gallery, each with the request that made it.
    /// Open to guests.
    func listShowcase() async throws -> [ShowcaseItem] {
        try await transport.send("GET", "/showcase", query: [:], body: nil)
    }

    /// List the language models the agent can run on, for the model menu.
    /// Open to guests.
    func listAgentModels() async throws -> [AgentModel] {
        try await transport.send("GET", "/agent-models", query: [:], body: nil)
    }

    /// List the agent's model menu as the interface shows it: one row per language model, named and described, with the app to send as agent_model. Hidden when there are fewer than two rows.
    /// Open to guests.
    func listAgentModelMenu() async throws -> [AgentModelEntry] {
        try await transport.send("GET", "/agent-models/menu", query: [:], body: nil)
    }

    /// Whether the agent has a language model to answer with right now. When it hasn't, a message that needs one is answered with a line saying chat isn't available, and nothing is charged; a message with an attachment, a character or a link is still taken.
    /// Open to guests.
    func getChatAvailability() async throws -> ChatAvailability {
        try await transport.send("GET", "/agent-models/availability", query: [:], body: nil)
    }

    /// List the readable name of each capability on offer and each model the agent can run on, as the interface shows it, with the model that does the work when known.
    /// Open to guests.
    func listCapabilityLabels() async throws -> [CapabilityLabel] {
        try await transport.send("GET", "/offerings/labels", query: [:], body: nil)
    }

    /// List the capabilities discovered on the network that this instance offers. With `place`, only those it offers in one part of its interface: what the agent can use in chat, what Create makes things with, real-time sessions for Live, or what can convert or export something in the library.
    /// Open to guests.
    func listCapabilities(place: String? = nil) async throws -> [Offering] {
        try await transport.send("GET", "/offerings", query: ["place": place.map { .string($0) }], body: nil)
    }

    /// List the model behind each capability on offer, with the most context it takes, where its runners say.
    /// Open to guests.
    func listModels() async throws -> [AppModel] {
        try await transport.send("GET", "/offerings/models", query: [:], body: nil)
    }

    /// List everything on offer as the interface's Models and Playground pages do: where each is used, what it costs the caller in credits, and a request to start from for one that a single request runs.
    /// Open to guests.
    func listCatalogue() async throws -> [CatalogueModel] {
        try await transport.send("GET", "/offerings/catalogue", query: [:], body: nil)
    }

    /// Run any discovered capability with a request body of your own.
    func runCapability(app: String, request: JSONValue? = nil, customer: String? = nil) async throws -> CapabilityRun {
        try await transport.send("POST", "/run", query: [:], body: ["app": .string(app), "request": request.map { $0 }, "customer": customer.map { .string($0) }])
    }

    /// What a run made with run_capability cost, by its job_id. `credits_final` is false until it has settled, which can take a minute: ask again.
    func getRunCost(id: String) async throws -> RunCost {
        try await transport.send("GET", "/run/\(APITransport.escape(id))/cost", query: [:], body: nil)
    }

    /// List the studio's mediums (video, image, audio) as the interface shows them: each one's modes, with the capability each mode runs and whether it is on offer, and its shapes, lengths and resolutions.
    /// Open to guests.
    func listStudioMediums() async throws -> [StudioMedium] {
        try await transport.send("GET", "/studio", query: [:], body: nil)
    }

    /// What one result of a generation would cost, before starting it, and whether the balance covers it. To change a video, send its library id as source: the price depends on how long it is, and one the model can't take is refused here with why. `approximate` marks a price that depends on how long the job takes.
    /// Open to guests.
    func quoteGeneration(kind: String, app: String, durationSeconds: Double? = nil, resolution: String? = nil, source: String? = nil) async throws -> Quote {
        try await transport.send("GET", "/generations/quote", query: ["kind": .string(kind), "app": .string(app), "duration_seconds": durationSeconds.map { .number($0) }, "resolution": resolution.map { .string($0) }, "source": source.map { .string($0) }], body: nil)
    }

    /// Generate a video, image or audio clip. Returns a job to poll with get_generation. Refused when the balance doesn't cover it, and with too_many_in_progress when as many as the account may have are already in flight (four for a person, more for a shared key); nothing is charged for a refusal. Send your own operation_ref to make a retry safe: the same one starts, and charges for, one generation. A capability that works from an input takes it as a library item id (from search_library, or a finished generation's media_id): image-to-video takes first_frame, last_frame and up to three references; video-to-video and image-edit need a source and take one reference, or on a model that swaps people a photo of each new person, up to four, from left to right. A model that changes a video keeps its length, and list_studio_mediums says how long it may be and whether a reference is needed. A video it can't take is refused with input_unsuitable before anything is charged.
    func createGeneration(kind: String, app: String, prompt: String, aspect: String? = nil, durationSeconds: Double? = nil, resolution: String? = nil, negativePrompt: String? = nil, firstFrame: String? = nil, lastFrame: String? = nil, references: [String]? = nil, source: String? = nil, operationRef: String? = nil, customer: String? = nil) async throws -> Generation {
        try await transport.send("POST", "/generations", query: [:], body: ["kind": .string(kind), "app": .string(app), "prompt": .string(prompt), "aspect": aspect.map { .string($0) }, "duration_seconds": durationSeconds.map { .number($0) }, "resolution": resolution.map { .string($0) }, "negative_prompt": negativePrompt.map { .string($0) }, "first_frame": firstFrame.map { .string($0) }, "last_frame": lastFrame.map { .string($0) }, "references": references.map { .array($0.map { .string($0) }) }, "source": source.map { .string($0) }, "operation_ref": operationRef.map { .string($0) }, "customer": customer.map { .string($0) }])
    }

    /// List the account's generations, newest first. Pass open to list only those still waiting or being made, which is how a client finds work it started before it was closed.
    func listGenerations(open: Bool? = nil) async throws -> [Generation] {
        try await transport.send("GET", "/generations", query: ["open": open.map { .bool($0) }], body: nil)
    }

    /// Check a generation. It is queued, then running, then succeeded with the library item it became (media_id) or failed with why (failure). progress is null unless whoever runs the job reports it.
    func getGeneration(id: String) async throws -> Generation {
        try await transport.send("GET", "/generations/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// Cancel a generation that is still waiting. Nothing is charged. One that is already being made can't be stopped and answers 409 already_started.
    func cancelGeneration(id: String) async throws -> Generation {
        try await transport.send("POST", "/generations/\(APITransport.escape(id))/cancel", query: [:], body: nil)
    }

    /// Write short memories from the end of a conversation, for the person's device to keep: what they like and what they are working on. Send the last few messages, at most 10, and what the device already keeps that is near them so nothing is written twice. Answers with at most 3, often none. The instance keeps none of it. It runs on the agent's language model and is charged like a reply.
    func extractMemories(messages: JSONValue, known: [String]? = nil) async throws -> [MemoryDraft] {
        try await transport.send("POST", "/memories/extract", query: [:], body: ["messages": messages, "known": known.map { .array($0.map { .string($0) }) }])
    }

    /// Turn up to 16 texts into vectors, for a device to keep beside its memories and search them by. The instance makes them with its own small model: nothing is sent to the network, nothing is charged, and nothing is kept. Each vector is scaled to unit length and sent as one signed byte a number, in base64. With no texts it answers only with the model that would make them. `model` is null and there are no vectors on an instance without the model, and a device then searches by keyword. Each person is held to a number of texts a minute.
    func embedTexts(texts: [String]) async throws -> Embeddings {
        try await transport.send("POST", "/embeddings", query: [:], body: ["texts": .array(texts.map { .string($0) })])
    }

    /// List the user's conversations with the agent, newest first.
    func listConversations() async throws -> [ConversationSummary] {
        try await transport.send("GET", "/conversations", query: [:], body: nil)
    }

    /// Start a conversation with the agent. It plans the job, calls capabilities and reports each step.
    func createConversation(text: String, app: String? = nil, aspect: String? = nil, durationSeconds: Double? = nil, attachmentIds: [String]? = nil, agentModel: String? = nil, characterSlug: String? = nil, memories: [String]? = nil) async throws -> Conversation {
        try await transport.send("POST", "/conversations", query: [:], body: ["text": .string(text), "app": app.map { .string($0) }, "aspect": aspect.map { .string($0) }, "duration_seconds": durationSeconds.map { .number($0) }, "attachment_ids": attachmentIds.map { .array($0.map { .string($0) }) }, "agent_model": agentModel.map { .string($0) }, "character_slug": characterSlug.map { .string($0) }, "memories": memories.map { .array($0.map { .string($0) }) }])
    }

    /// Read a conversation, including the agent's steps, results and any video analysis.
    func getConversation(id: String) async throws -> Conversation {
        try await transport.send("GET", "/conversations/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// Delete a conversation. Its shots stay in the library. This can't be undone.
    func deleteConversation(id: String) async throws -> Deleted {
        try await transport.send("DELETE", "/conversations/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// Send a follow-up message in a conversation.
    func sendMessage(id: String, text: String, app: String? = nil, aspect: String? = nil, durationSeconds: Double? = nil, attachmentIds: [String]? = nil, agentModel: String? = nil, characterSlug: String? = nil, history: JSONValue? = nil, memories: [String]? = nil) async throws -> Conversation {
        try await transport.send("POST", "/conversations/\(APITransport.escape(id))/messages", query: [:], body: ["text": .string(text), "app": app.map { .string($0) }, "aspect": aspect.map { .string($0) }, "duration_seconds": durationSeconds.map { .number($0) }, "attachment_ids": attachmentIds.map { .array($0.map { .string($0) }) }, "agent_model": agentModel.map { .string($0) }, "character_slug": characterSlug.map { .string($0) }, "history": history.map { $0 }, "memories": memories.map { .array($0.map { .string($0) }) }])
    }

    /// Search the user's media by what is in it: subjects, places, actions, tags.
    func searchLibrary(query: String? = nil, kind: String? = nil) async throws -> [MediaItem] {
        try await transport.send("GET", "/library", query: ["query": query.map { .string($0) }, "kind": kind.map { .string($0) }], body: nil)
    }

    /// Show something the person made to everyone in their workspace, or take it back. Until it is shared only they can see it.
    func shareMedia(id: String, shared: Bool) async throws -> MediaItem {
        try await transport.send("PATCH", "/library/\(APITransport.escape(id))", query: [:], body: ["shared": .bool(shared)])
    }

    /// Delete an item from the library. This can't be undone.
    func deleteMedia(id: String) async throws -> Deleted {
        try await transport.send("DELETE", "/library/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// Report something made here, such as an offensive picture or video, to the people who run the instance. They can open that one result and the words it was made from until they have decided. A person can have 20 of their own open at once; one more is refused with too_many. From an app, send this when one of its users reports something, and follow the decision with get_result_report. As an agent, send it only when the person asks.
    func reportResult(id: String, reason: String, note: String? = nil, endUser: String? = nil) async throws -> ResultReport {
        try await transport.send("POST", "/library/\(APITransport.escape(id))/report", query: [:], body: ["reason": .string(reason), "note": note.map { .string($0) }, "end_user": endUser.map { .string($0) }])
    }

    /// Report one of the agent's replies in a conversation, such as offensive words, to the people who run the instance. They can read that one reply and the message it answers until they have decided. A person can have 20 of their own open at once; one more is refused with too_many. Follow the decision with get_result_report. As an agent, send it only when the person asks.
    func reportReply(id: String, messageId: String, reason: String, note: String? = nil, text: String? = nil, asked: String? = nil, endUser: String? = nil) async throws -> ResultReport {
        try await transport.send("POST", "/conversations/\(APITransport.escape(id))/messages/\(APITransport.escape(messageId))/report", query: [:], body: ["reason": .string(reason), "note": note.map { .string($0) }, "text": text.map { .string($0) }, "asked": asked.map { .string($0) }, "end_user": endUser.map { .string($0) }])
    }

    /// Follow a report you sent with report_result or report_reply. Its state is open until the people who run the instance decide, then dismissed, when they left the result as it is, or removed, when they deleted it here. If you kept a copy of a removed one, delete that too.
    func getResultReport(id: String) async throws -> ResultReport {
        try await transport.send("GET", "/reports/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// Ask to add a photo or video from the device to the library. Answers with where to send the file: send its bytes to `url` with `method` and exactly the `headers` given, and no sign-in, since the address is its own permission and may be on another host. An address starting with `/` is on this instance. Then call complete_upload.
    func requestUpload(kind: String, name: String, contentType: String, sizeBytes: Double, aspect: String? = nil, purpose: String? = nil) async throws -> UploadTicket {
        try await transport.send("POST", "/uploads", query: [:], body: ["kind": .string(kind), "name": .string(name), "content_type": .string(contentType), "size_bytes": .number(sizeBytes), "aspect": aspect.map { .string($0) }, "purpose": purpose.map { .string($0) }])
    }

    /// Say that the file a request_upload ticket was given for has been sent. The instance checks it arrived as declared and answers with the library item. Safe to repeat.
    func completeUpload(id: String) async throws -> MediaItem {
        try await transport.send("POST", "/uploads/\(APITransport.escape(id))/complete", query: [:], body: nil)
    }

    /// Ask about a video: summarise it, find moments, answer a question.
    func understandVideo(source: String, question: String) async throws -> VideoAnalysis {
        try await transport.send("POST", "/understand", query: [:], body: ["source": .string(source), "question": .string(question)])
    }

    /// List characters to cast in a scene: the person's own, then those shared on the instance. Characters for adults only are listed only to someone on the web who switched adult content on.
    /// Open to guests.
    func listCharacters(query: String? = nil, scope: String? = nil) async throws -> [Character] {
        try await transport.send("GET", "/characters", query: ["query": query.map { .string($0) }, "scope": scope.map { .string($0) }], body: nil)
    }

    /// Create a character to cast in scenes. It is private unless shared with everyone in the workspace, or made public to everyone on the instance.
    func createCharacter(name: String, description: String, greeting: String, tagline: String? = nil, look: String? = nil, visibility: String? = nil, shared: Bool? = nil, mature: Bool? = nil, pictureIds: [String]? = nil, rightsConfirmed: Bool? = nil) async throws -> Character {
        try await transport.send("POST", "/characters", query: [:], body: ["name": .string(name), "description": .string(description), "greeting": .string(greeting), "tagline": tagline.map { .string($0) }, "look": look.map { .string($0) }, "visibility": visibility.map { .string($0) }, "shared": shared.map { .bool($0) }, "mature": mature.map { .bool($0) }, "picture_ids": pictureIds.map { .array($0.map { .string($0) }) }, "rights_confirmed": rightsConfirmed.map { .bool($0) }])
    }

    /// One character: who they are, how they open and who made them.
    /// Open to guests.
    func getCharacter(slug: String) async throws -> Character {
        try await transport.send("GET", "/characters/\(APITransport.escape(slug))", query: [:], body: nil)
    }

    /// Change one of the person's own characters: any of its words, or whether it is shared. Its slug stays the same, so links to it keep working.
    func updateCharacter(slug: String, name: String? = nil, tagline: String? = nil, description: String? = nil, greeting: String? = nil, look: String? = nil, visibility: String? = nil, shared: Bool? = nil, mature: Bool? = nil, pictureIds: [String]? = nil, rightsConfirmed: Bool? = nil) async throws -> Character {
        try await transport.send("PATCH", "/characters/\(APITransport.escape(slug))", query: [:], body: ["name": name.map { .string($0) }, "tagline": tagline.map { .string($0) }, "description": description.map { .string($0) }, "greeting": greeting.map { .string($0) }, "look": look.map { .string($0) }, "visibility": visibility.map { .string($0) }, "shared": shared.map { .bool($0) }, "mature": mature.map { .bool($0) }, "picture_ids": pictureIds.map { .array($0.map { .string($0) }) }, "rights_confirmed": rightsConfirmed.map { .bool($0) }])
    }

    /// Delete one of the person's own characters. What was made with it stays in the library. This can't be undone.
    func deleteCharacter(slug: String) async throws -> Deleted {
        try await transport.send("DELETE", "/characters/\(APITransport.escape(slug))", query: [:], body: nil)
    }

    /// Report a shared character to the instance's operator, with a reason.
    func reportCharacter(slug: String, reason: String, note: String? = nil) async throws -> CharacterReport {
        try await transport.send("POST", "/characters/\(APITransport.escape(slug))/report", query: [:], body: ["reason": .string(reason), "note": note.map { .string($0) }])
    }

    /// Block a shared character: it, and everything else by its author, is hidden from the person from now on.
    func blockCharacter(slug: String) async throws -> CharacterBlock {
        try await transport.send("POST", "/characters/\(APITransport.escape(slug))/block", query: [:], body: nil)
    }

    /// Call a character, by voice or on video. It is billed by the second until it is ended.
    func startCall(slug: String, mode: String? = nil) async throws -> CharacterCall {
        try await transport.send("POST", "/characters/\(APITransport.escape(slug))/calls", query: [:], body: ["mode": mode.map { .string($0) }])
    }

    /// End a call with a character.
    func endCall(id: String) async throws -> CharacterCall {
        try await transport.send("DELETE", "/calls/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// The user's plan, the plans and credit packs on offer, and what the payment provider supports.
    func getAccount() async throws -> PlanAndCredits {
        try await transport.send("GET", "/account", query: [:], body: nil)
    }

    /// Buy a credit pack, from get_account, for the account the person is working in. In a workspace only its owner may.
    func buyCreditPack(packId: String, operationRef: String) async throws -> CreditBalance {
        try await transport.send("POST", "/account/packs", query: [:], body: ["pack_id": .string(packId), "operation_ref": .string(operationRef)])
    }

    /// Buy an amount of credit of the person's own choosing, within the range get_account gives.
    func buyCredits(amount: String, currency: String, operationRef: String) async throws -> CreditBalance {
        try await transport.send("POST", "/account/credits", query: [:], body: ["amount": .string(amount), "currency": .string(currency), "operation_ref": .string(operationRef)])
    }

    /// Buy credits by card, where get_account says by_card. Answers with the address of a page of Stripe's to pay on. The person comes back to return_path with card_payment, the purchase's id, in it.
    func startPurchase(amount: String, currency: String, returnPath: String, operationRef: String) async throws -> PurchasePage {
        try await transport.send("POST", "/account/purchases", query: [:], body: ["amount": .string(amount), "currency": .string(currency), "return_path": .string(returnPath), "operation_ref": .string(operationRef)])
    }

    /// Where one of the person's own purchases by card has got to. Its credits are there once it is added.
    func getPurchase(id: String) async throws -> CreditPurchase {
        try await transport.send("GET", "/account/purchases/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// Choose or switch the plan of the account the person is working in, or cancel it with null. Answers with the account as it then stands.
    func changePlan(planId: String? = nil) async throws -> PlanAndCredits {
        try await transport.send("PUT", "/account/plan", query: [:], body: ["plan_id": planId.map { .string($0) }])
    }

    /// Who to ask for a larger budget, where the instance's owner pays. Nobody on an instance that sells, or for someone on the team that runs it.
    func listOwners() async throws -> [InstanceOwner] {
        try await transport.send("GET", "/owners", query: [:], body: nil)
    }

    /// Make a workspace, which the person then owns. An app starts working in it at once. Answers with their accounts as they now stand.
    func createWorkspace(name: String) async throws -> AccountList {
        try await transport.send("POST", "/workspaces", query: [:], body: ["name": .string(name)])
    }

    /// The workspace the person is working in: its members, each with their role and what they used, and invitations waiting, as the person's role lets them see it.
    func getWorkspace() async throws -> WorkspaceDetail {
        try await transport.send("GET", "/workspace", query: [:], body: nil)
    }

    /// Rename the workspace the person is working in.
    func renameWorkspace(name: String) async throws -> Workspace {
        try await transport.send("PATCH", "/workspace", query: [:], body: ["name": .string(name)])
    }

    /// Make a link that lets someone join the workspace, once, within 7 days. With an email address, only an account with that address can use it, and asking again renews it.
    func inviteMember(role: String, email: String? = nil) async throws -> WorkspaceInvitation {
        try await transport.send("POST", "/workspace/invitations", query: [:], body: ["role": .string(role), "email": email.map { .string($0) }])
    }

    /// Withdraw an invitation to the workspace.
    func revokeInvitation(id: String) async throws -> Deleted {
        try await transport.send("DELETE", "/workspace/invitations/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// Make a member of the workspace an admin, or an admin a member.
    func setMemberRole(id: String, role: String) async throws -> WorkspaceMember {
        try await transport.send("PATCH", "/workspace/members/\(APITransport.escape(id))", query: [:], body: ["role": .string(role)])
    }

    /// Remove someone from the workspace.
    func removeMember(id: String) async throws -> Deleted {
        try await transport.send("DELETE", "/workspace/members/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// Set the most a member may spend from the workspace in a calendar month (UTC), or take the limit away. The owner has none.
    func setMemberLimit(id: String, credits: JSONValue? = nil) async throws -> WorkspaceDetail {
        try await transport.send("PUT", "/workspace/members/\(APITransport.escape(id))/limit", query: [:], body: ["credits": credits.map { $0 }])
    }

    /// Make another member the workspace's owner. The person becomes an admin.
    func transferWorkspace(userId: String) async throws -> Workspace {
        try await transport.send("POST", "/workspace/transfer", query: [:], body: ["user_id": .string(userId)])
    }

    /// Leave the workspace the person is working in. An app goes back to their own. Answers with their accounts as they now stand.
    func leaveWorkspace() async throws -> AccountList {
        try await transport.send("POST", "/workspace/leave", query: [:], body: nil)
    }

    /// What the workspace used, by member and by API key. For its owner and admins.
    func getMemberUsage() async throws -> [MemberUsageRow] {
        try await transport.send("GET", "/workspace/usage", query: [:], body: nil)
    }

    /// The user's settings: asking before spending, default shape and length, Enter to send, memory, and adult content.
    func getPreferences() async throws -> Preferences {
        try await transport.send("GET", "/preferences", query: [:], body: nil)
    }

    /// Change some of the user's settings. A setting that doesn't exist, or a value one can't take, is refused. Adult content and the age confirmation can only be changed on the web, never from a phone.
    func updatePreferences(confirmBeforeSpending: Bool? = nil, enterSends: Bool? = nil, defaultAspect: String? = nil, defaultDuration: Double? = nil, ageConfirmed: Bool? = nil, adultContent: Bool? = nil, memory: Bool? = nil, makeMemories: Bool? = nil) async throws -> Preferences {
        try await transport.send("PATCH", "/preferences", query: [:], body: ["confirmBeforeSpending": confirmBeforeSpending.map { .bool($0) }, "enterSends": enterSends.map { .bool($0) }, "defaultAspect": defaultAspect.map { .string($0) }, "defaultDuration": defaultDuration.map { .number($0) }, "ageConfirmed": ageConfirmed.map { .bool($0) }, "adultContent": adultContent.map { .bool($0) }, "memory": memory.map { .bool($0) }, "makeMemories": makeMemories.map { .bool($0) }])
    }

    /// Who can see a job on this instance: the instance operator and the compute operator, for each way of running it.
    /// Open to guests.
    func getPrivacy() async throws -> PrivacyDescription {
        try await transport.send("GET", "/privacy", query: [:], body: nil)
    }

    /// The user's balance and budget: what they were given, what they have used and what is left. Only the owner and admins of a workspace are told. For anyone else `withheld` is true and the amounts are zero.
    func getBalance() async throws -> CreditBalance {
        try await transport.send("GET", "/balance", query: [:], body: nil)
    }

    /// The user's own jobs, newest first, with how each ended and what it cost. The cost is null until it is final. At most 100.
    func listJobs(limit: JSONValue? = nil) async throws -> [OwnJob] {
        try await transport.send("GET", "/jobs", query: ["limit": limit.map { $0 }], body: nil)
    }

    /// What the user has spent, by capability, and recent jobs.
    func getUsage() async throws -> Usage {
        try await transport.send("GET", "/usage", query: [:], body: nil)
    }

    /// With a shared key: what each of your customers cost, for the ones you named with `customer`, most first. `customer` is null for what you ran without naming one. `cost_usd` is what the network was paid; `pending` counts jobs whose cost isn't final and so isn't in it. Without from, the 30 days before until. Jobs from before `since` were never counted.
    func getCustomerCosts(from: String? = nil, until: String? = nil) async throws -> CustomerCosts {
        try await transport.send("GET", "/usage/customers", query: ["from": from.map { .string($0) }, "until": until.map { .string($0) }], body: nil)
    }

    /// With a shared key: take one of your customers' ids off everything kept here for this key. What they cost stays, under no customer. `deleted` is false when nothing had it.
    func forgetCustomer(customer: String) async throws -> Deleted {
        try await transport.send("DELETE", "/usage/customers/\(APITransport.escape(customer))", query: [:], body: nil)
    }

    /// Open a real-time session, such as a live restyle of a camera. It stays open and is billed by the second until closed.
    func openSession(app: String, prompt: String, source: String? = nil, destinationIds: [String]? = nil, record: Bool? = nil) async throws -> LiveSession {
        try await transport.send("POST", "/sessions", query: [:], body: ["app": .string(app), "prompt": .string(prompt), "source": source.map { .string($0) }, "destination_ids": destinationIds.map { .array($0.map { .string($0) }) }, "record": record.map { .bool($0) }])
    }

    /// Change a running session's prompt without closing it.
    func updateSession(id: String, prompt: String) async throws -> LiveSession {
        try await transport.send("PATCH", "/sessions/\(APITransport.escape(id))", query: [:], body: ["prompt": .string(prompt)])
    }

    /// Close a real-time session.
    func closeSession(id: String) async throws -> LiveSession {
        try await transport.send("DELETE", "/sessions/\(APITransport.escape(id))", query: [:], body: nil)
    }

    /// The latest reading of a running session's output: its bitrate, frames and delay.
    func getSessionHealth(id: String) async throws -> LiveHealth {
        try await transport.send("GET", "/sessions/\(APITransport.escape(id))/health", query: [:], body: nil)
    }

    /// List the looks the person saved for Live.
    func listLiveLooks() async throws -> [LiveLook] {
        try await transport.send("GET", "/live/looks", query: [:], body: nil)
    }

    /// Save a look for Live, to switch to while on air.
    func saveLiveLook(name: String, prompt: String) async throws -> LiveLook {
        try await transport.send("POST", "/live/looks", query: [:], body: ["name": .string(name), "prompt": .string(prompt)])
    }

    /// List where the person's streams can be sent. A stream key is never given back, only its last four characters.
    func listLiveDestinations() async throws -> [LiveDestination] {
        try await transport.send("GET", "/live/destinations", query: [:], body: nil)
    }

    /// Add somewhere to send a stream.
    func addLiveDestination(platform: String, label: String, url: String, streamKey: String) async throws -> LiveDestination {
        try await transport.send("POST", "/live/destinations", query: [:], body: ["platform": .string(platform), "label": .string(label), "url": .string(url), "stream_key": .string(streamKey)])
    }

    /// Remove somewhere streams can be sent.
    func removeLiveDestination(id: String) async throws -> Deleted {
        try await transport.send("DELETE", "/live/destinations/\(APITransport.escape(id))", query: [:], body: nil)
    }
}
