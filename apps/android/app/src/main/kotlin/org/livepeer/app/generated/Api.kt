// Generated from docs/mobile/openapi.json by packages/mobile-codegen.
// Do not edit: change apps/web/lib/public-api/operations.ts or the API client's types and run `pnpm mobile:generate`.

package org.livepeer.app.generated

import org.livepeer.app.api.ApiTransport
import kotlinx.serialization.builtins.ListSerializer
import kotlinx.serialization.builtins.MapSerializer
import kotlinx.serialization.builtins.nullable
import kotlinx.serialization.builtins.serializer
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive

/** One function per operation in the instance's API. The same list serves REST, MCP and the web interface. */
@Suppress("unused")
class Api(private val transport: ApiTransport) {
    /** Describe this instance: its name, logo and theme, what it serves, how to sign in and its content settings. Open to guests. */
    suspend fun getInstance(): InstanceDescription =
        transport.send(InstanceDescription.serializer(), "GET", "/instance", query = emptyMap(), body = null)

    /** Native apps: collect a finished sign-in with the one-time code from the sign-in callback and the PKCE verifier. Answers with a device session token, shown once. Open to guests. */
    suspend fun createDeviceSession(code: String, verifier: String, platform: String, deviceName: String? = null): DeviceToken =
        transport.send(DeviceToken.serializer(), "POST", "/auth/device", query = emptyMap(), body = mapOf("code" to JsonPrimitive(code), "verifier" to JsonPrimitive(verifier), "platform" to JsonPrimitive(platform), "device_name" to deviceName?.let { JsonPrimitive(it) }))

    /** Native apps: sign this device out by ending the device session making the request. */
    suspend fun endDeviceSession(): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/auth/device", query = emptyMap(), body = null)

    /** The signed-in person: their name, email, balance and whether they run this instance. An app the owner runs may ask this, and an agent may not. */
    suspend fun getMe(): Me =
        transport.send(Me.serializer(), "GET", "/me", query = emptyMap(), body = null)

    /** Delete the signed-in person's account, on their own request: their phones are signed out, and their blocks and API keys forgotten. This can't be undone. */
    suspend fun deleteAccount(): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/me", query = emptyMap(), body = null)

    /** The accounts the person can work in (their own, and the workspaces they belong to, each with their role and its balance), which one is current, and invitations waiting, to answer with accept_invitation or decline_invitation. */
    suspend fun listAccounts(): AccountList =
        transport.send(AccountList.serializer(), "GET", "/accounts", query = emptyMap(), body = null)

    /** Join the workspace an invitation waiting for the person is for. A native app starts working in it at once. Answers with their accounts as they now stand. */
    suspend fun acceptInvitation(id: String): AccountList =
        transport.send(AccountList.serializer(), "POST", "/invitations/${ApiTransport.escape(id)}/accept", query = emptyMap(), body = null)

    /** Decline an invitation waiting for the person. Answers with their accounts, the invitation gone. */
    suspend fun declineInvitation(id: String): AccountList =
        transport.send(AccountList.serializer(), "POST", "/invitations/${ApiTransport.escape(id)}/decline", query = emptyMap(), body = null)

    /** From a native app: work in another of the person's accounts, their own or a workspace they belong to. Everything the app then reads and makes is that account's. */
    suspend fun switchAccount(accountId: String): AccountList =
        transport.send(AccountList.serializer(), "POST", "/accounts/current", query = emptyMap(), body = mapOf("account_id" to JsonPrimitive(accountId)))

    /** List the phones and tablets signed in to the person's account, most recently used first. */
    suspend fun listDevices(): List<DeviceSession> =
        transport.send(ListSerializer(DeviceSession.serializer()), "GET", "/devices", query = emptyMap(), body = null)

    /** Sign one of the person's devices out. The app on it returns to signed out on its next request. */
    suspend fun revokeDevice(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/devices/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** List the browsers signed in to the person's account on the web, most recently used first. */
    suspend fun listBrowserSessions(): List<BrowserSession> =
        transport.send(ListSerializer(BrowserSession.serializer()), "GET", "/browsers", query = emptyMap(), body = null)

    /** Sign the person out of every browser but the one asking. Asked from a phone, that is every browser. */
    suspend fun revokeOtherBrowserSessions(): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/browsers", query = emptyMap(), body = null)

    /** Sign one of the person's browsers out. It is asked to sign in again on its next request. */
    suspend fun revokeBrowserSession(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/browsers/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** List the agents the person connected by signing in, most recently used first. */
    suspend fun listAgents(): List<ConnectedAgent> =
        transport.send(ListSerializer(ConnectedAgent.serializer()), "GET", "/agents", query = emptyMap(), body = null)

    /** Set the most one of the person's agents may spend in a calendar month (UTC), or null for no limit. With a limit it can only make things whose price is known before they start. */
    suspend fun setAgentLimit(id: String, limitCredits: JsonElement? = null): ConnectedAgent =
        transport.send(ConnectedAgent.serializer(), "PATCH", "/agents/${ApiTransport.escape(id)}", query = emptyMap(), body = mapOf("limit_credits" to limitCredits?.let { it }))

    /** Disconnect one of the person's agents. It stops on its next request, and has to be connected again. */
    suspend fun disconnectAgent(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/agents/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** List the starting points shown on Home, each with example requests. Open to guests. */
    suspend fun listPromptStarters(): List<PromptStarter> =
        transport.send(ListSerializer(PromptStarter.serializer()), "GET", "/starters", query = emptyMap(), body = null)

    /** List the examples in the instance's gallery, each with the request that made it. Open to guests. */
    suspend fun listShowcase(): List<ShowcaseItem> =
        transport.send(ListSerializer(ShowcaseItem.serializer()), "GET", "/showcase", query = emptyMap(), body = null)

    /** List the language models the agent can run on, for the model menu. Open to guests. */
    suspend fun listAgentModels(): List<AgentModel> =
        transport.send(ListSerializer(AgentModel.serializer()), "GET", "/agent-models", query = emptyMap(), body = null)

    /** List the agent's model menu as the interface shows it: one row per language model, named and described, with the app to send as agent_model. Hidden when there are fewer than two rows. Open to guests. */
    suspend fun listAgentModelMenu(): List<AgentModelEntry> =
        transport.send(ListSerializer(AgentModelEntry.serializer()), "GET", "/agent-models/menu", query = emptyMap(), body = null)

    /** Whether the agent has a language model to answer with right now. When it hasn't, a message that needs one is answered with a line saying chat isn't available, and nothing is charged; a message with an attachment, a character or a link is still taken. Open to guests. */
    suspend fun getChatAvailability(): ChatAvailability =
        transport.send(ChatAvailability.serializer(), "GET", "/agent-models/availability", query = emptyMap(), body = null)

    /** List the readable name of each capability on offer and each model the agent can run on, as the interface shows it, with the model that does the work when known. Open to guests. */
    suspend fun listCapabilityLabels(): List<CapabilityLabel> =
        transport.send(ListSerializer(CapabilityLabel.serializer()), "GET", "/offerings/labels", query = emptyMap(), body = null)

    /** List the capabilities discovered on the network that this instance offers. Open to guests. */
    suspend fun listCapabilities(): List<Offering> =
        transport.send(ListSerializer(Offering.serializer()), "GET", "/offerings", query = emptyMap(), body = null)

    /** Run any discovered capability with a request body of your own. */
    suspend fun runCapability(app: String, request: JsonElement? = null): CapabilityRun =
        transport.send(CapabilityRun.serializer(), "POST", "/run", query = emptyMap(), body = mapOf("app" to JsonPrimitive(app), "request" to request?.let { it }))

    /** List the studio's mediums (video, image, audio) as the interface shows them: each one's modes, with the capability each mode runs and whether it is on offer, and its shapes, lengths and resolutions. Open to guests. */
    suspend fun listStudioMediums(): List<StudioMedium> =
        transport.send(ListSerializer(StudioMedium.serializer()), "GET", "/studio", query = emptyMap(), body = null)

    /** What one result of a generation would cost, before starting it, and whether the balance covers it. `approximate` marks a price that depends on how long the job takes. Open to guests. */
    suspend fun quoteGeneration(kind: String, app: String, durationSeconds: Double? = null, resolution: String? = null): Quote =
        transport.send(Quote.serializer(), "GET", "/generations/quote", query = mapOf("kind" to JsonPrimitive(kind), "app" to JsonPrimitive(app), "duration_seconds" to durationSeconds?.let { JsonPrimitive(it) }, "resolution" to resolution?.let { JsonPrimitive(it) }), body = null)

    /** Generate a video, image or audio clip. Returns a job to poll with get_generation. Refused when the balance doesn't cover it, and with too_many_in_progress when as many as the account may have are already in flight (four for a person, more for a shared key); nothing is charged for a refusal. Send your own operation_ref to make a retry safe: the same one starts, and charges for, one generation. A capability that works from an input takes it as a library item id (from search_library, or a finished generation's media_id): image-to-video takes first_frame, last_frame and up to three references; video-to-video and image-edit need a source and take one reference. */
    suspend fun createGeneration(kind: String, app: String, prompt: String, aspect: String? = null, durationSeconds: Double? = null, resolution: String? = null, negativePrompt: String? = null, firstFrame: String? = null, lastFrame: String? = null, references: List<String>? = null, source: String? = null, operationRef: String? = null): Generation =
        transport.send(Generation.serializer(), "POST", "/generations", query = emptyMap(), body = mapOf("kind" to JsonPrimitive(kind), "app" to JsonPrimitive(app), "prompt" to JsonPrimitive(prompt), "aspect" to aspect?.let { JsonPrimitive(it) }, "duration_seconds" to durationSeconds?.let { JsonPrimitive(it) }, "resolution" to resolution?.let { JsonPrimitive(it) }, "negative_prompt" to negativePrompt?.let { JsonPrimitive(it) }, "first_frame" to firstFrame?.let { JsonPrimitive(it) }, "last_frame" to lastFrame?.let { JsonPrimitive(it) }, "references" to references?.let { JsonArray(it.map(::JsonPrimitive)) }, "source" to source?.let { JsonPrimitive(it) }, "operation_ref" to operationRef?.let { JsonPrimitive(it) }))

    /** List the account's generations, newest first. Pass open to list only those still waiting or being made, which is how a client finds work it started before it was closed. */
    suspend fun listGenerations(open: Boolean? = null): List<Generation> =
        transport.send(ListSerializer(Generation.serializer()), "GET", "/generations", query = mapOf("open" to open?.let { JsonPrimitive(it) }), body = null)

    /** Check a generation. It is queued, then running, then succeeded with the library item it became (media_id) or failed with why (failure). progress is null unless whoever runs the job reports it. */
    suspend fun getGeneration(id: String): Generation =
        transport.send(Generation.serializer(), "GET", "/generations/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** Cancel a generation that is still waiting. Nothing is charged. One that is already being made can't be stopped and answers 409 already_started. */
    suspend fun cancelGeneration(id: String): Generation =
        transport.send(Generation.serializer(), "POST", "/generations/${ApiTransport.escape(id)}/cancel", query = emptyMap(), body = null)

    /** Write short memories from the end of a conversation, for the person's device to keep: what they like and what they are working on. Send the last few messages, at most 10, and what the device already keeps that is near them so nothing is written twice. Answers with at most 3, often none. The instance keeps none of it. It runs on the agent's language model and is charged like a reply. */
    suspend fun extractMemories(messages: JsonElement, known: List<String>? = null): List<MemoryDraft> =
        transport.send(ListSerializer(MemoryDraft.serializer()), "POST", "/memories/extract", query = emptyMap(), body = mapOf("messages" to messages, "known" to known?.let { JsonArray(it.map(::JsonPrimitive)) }))

    /** Turn up to 16 texts into vectors, for a device to keep beside its memories and search them by. The instance makes them with its own small model: nothing is sent to the network, nothing is charged, and nothing is kept. Each vector is scaled to unit length and sent as one signed byte a number, in base64. With no texts it answers only with the model that would make them. `model` is null and there are no vectors on an instance without the model, and a device then searches by keyword. Each person is held to a number of texts a minute. */
    suspend fun embedTexts(texts: List<String>): Embeddings =
        transport.send(Embeddings.serializer(), "POST", "/embeddings", query = emptyMap(), body = mapOf("texts" to JsonArray(texts.map(::JsonPrimitive))))

    /** List the user's conversations with the agent, newest first. */
    suspend fun listConversations(): List<ConversationSummary> =
        transport.send(ListSerializer(ConversationSummary.serializer()), "GET", "/conversations", query = emptyMap(), body = null)

    /** Start a conversation with the agent. It plans the job, calls capabilities and reports each step. */
    suspend fun createConversation(text: String, app: String? = null, aspect: String? = null, durationSeconds: Double? = null, attachmentIds: List<String>? = null, agentModel: String? = null, characterSlug: String? = null, memories: List<String>? = null): Conversation =
        transport.send(Conversation.serializer(), "POST", "/conversations", query = emptyMap(), body = mapOf("text" to JsonPrimitive(text), "app" to app?.let { JsonPrimitive(it) }, "aspect" to aspect?.let { JsonPrimitive(it) }, "duration_seconds" to durationSeconds?.let { JsonPrimitive(it) }, "attachment_ids" to attachmentIds?.let { JsonArray(it.map(::JsonPrimitive)) }, "agent_model" to agentModel?.let { JsonPrimitive(it) }, "character_slug" to characterSlug?.let { JsonPrimitive(it) }, "memories" to memories?.let { JsonArray(it.map(::JsonPrimitive)) }))

    /** Read a conversation, including the agent's steps, results and any video analysis. */
    suspend fun getConversation(id: String): Conversation =
        transport.send(Conversation.serializer(), "GET", "/conversations/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** Delete a conversation. Its shots stay in the library. This can't be undone. */
    suspend fun deleteConversation(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/conversations/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** Send a follow-up message in a conversation. */
    suspend fun sendMessage(id: String, text: String, app: String? = null, aspect: String? = null, durationSeconds: Double? = null, attachmentIds: List<String>? = null, agentModel: String? = null, characterSlug: String? = null, history: JsonElement? = null, memories: List<String>? = null): Conversation =
        transport.send(Conversation.serializer(), "POST", "/conversations/${ApiTransport.escape(id)}/messages", query = emptyMap(), body = mapOf("text" to JsonPrimitive(text), "app" to app?.let { JsonPrimitive(it) }, "aspect" to aspect?.let { JsonPrimitive(it) }, "duration_seconds" to durationSeconds?.let { JsonPrimitive(it) }, "attachment_ids" to attachmentIds?.let { JsonArray(it.map(::JsonPrimitive)) }, "agent_model" to agentModel?.let { JsonPrimitive(it) }, "character_slug" to characterSlug?.let { JsonPrimitive(it) }, "history" to history?.let { it }, "memories" to memories?.let { JsonArray(it.map(::JsonPrimitive)) }))

    /** Search the user's media by what is in it: subjects, places, actions, tags. */
    suspend fun searchLibrary(query: String? = null, kind: String? = null): List<MediaItem> =
        transport.send(ListSerializer(MediaItem.serializer()), "GET", "/library", query = mapOf("query" to query?.let { JsonPrimitive(it) }, "kind" to kind?.let { JsonPrimitive(it) }), body = null)

    /** Delete an item from the library. This can't be undone. */
    suspend fun deleteMedia(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/library/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** Report something made here, such as an offensive picture or video, to the people who run the instance. They can open that one result and the words it was made from until they have decided. From an app, send this when one of its users reports something, and follow the decision with get_result_report. As an agent, send it only when the person asks. */
    suspend fun reportResult(id: String, reason: String, note: String? = null, endUser: String? = null): ResultReport =
        transport.send(ResultReport.serializer(), "POST", "/library/${ApiTransport.escape(id)}/report", query = emptyMap(), body = mapOf("reason" to JsonPrimitive(reason), "note" to note?.let { JsonPrimitive(it) }, "end_user" to endUser?.let { JsonPrimitive(it) }))

    /** Follow a report you sent with report_result. Its state is open until the people who run the instance decide, then dismissed, when they left the result as it is, or removed, when they deleted it here. If you kept a copy of a removed one, delete that too. */
    suspend fun getResultReport(id: String): ResultReport =
        transport.send(ResultReport.serializer(), "GET", "/reports/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** Ask to add a photo or video from the device to the library. Answers with where to send the file: send its bytes to `url` with `method` and exactly the `headers` given, and no sign-in, since the address is its own permission and may be on another host. An address starting with `/` is on this instance. Then call complete_upload. */
    suspend fun requestUpload(kind: String, name: String, contentType: String, sizeBytes: Double, aspect: String? = null, purpose: String? = null): UploadTicket =
        transport.send(UploadTicket.serializer(), "POST", "/uploads", query = emptyMap(), body = mapOf("kind" to JsonPrimitive(kind), "name" to JsonPrimitive(name), "content_type" to JsonPrimitive(contentType), "size_bytes" to JsonPrimitive(sizeBytes), "aspect" to aspect?.let { JsonPrimitive(it) }, "purpose" to purpose?.let { JsonPrimitive(it) }))

    /** Say that the file a request_upload ticket was given for has been sent. The instance checks it arrived as declared and answers with the library item. Safe to repeat. */
    suspend fun completeUpload(id: String): MediaItem =
        transport.send(MediaItem.serializer(), "POST", "/uploads/${ApiTransport.escape(id)}/complete", query = emptyMap(), body = null)

    /** Ask about a video: summarise it, find moments, answer a question. */
    suspend fun understandVideo(source: String, question: String): VideoAnalysis =
        transport.send(VideoAnalysis.serializer(), "POST", "/understand", query = emptyMap(), body = mapOf("source" to JsonPrimitive(source), "question" to JsonPrimitive(question)))

    /** List characters to cast in a scene: the person's own, then those shared on the instance. Characters for adults only aren't listed. Open to guests. */
    suspend fun listCharacters(query: String? = null): List<Character> =
        transport.send(ListSerializer(Character.serializer()), "GET", "/characters", query = mapOf("query" to query?.let { JsonPrimitive(it) }), body = null)

    /** Create a character to cast in scenes. It is private unless shared with everyone on the instance. */
    suspend fun createCharacter(name: String, description: String, greeting: String, tagline: String? = null, look: String? = null, visibility: String? = null, pictureIds: List<String>? = null, rightsConfirmed: Boolean? = null): Character =
        transport.send(Character.serializer(), "POST", "/characters", query = emptyMap(), body = mapOf("name" to JsonPrimitive(name), "description" to JsonPrimitive(description), "greeting" to JsonPrimitive(greeting), "tagline" to tagline?.let { JsonPrimitive(it) }, "look" to look?.let { JsonPrimitive(it) }, "visibility" to visibility?.let { JsonPrimitive(it) }, "picture_ids" to pictureIds?.let { JsonArray(it.map(::JsonPrimitive)) }, "rights_confirmed" to rightsConfirmed?.let { JsonPrimitive(it) }))

    /** One character: who they are, how they open and who made them. Open to guests. */
    suspend fun getCharacter(slug: String): Character =
        transport.send(Character.serializer(), "GET", "/characters/${ApiTransport.escape(slug)}", query = emptyMap(), body = null)

    /** Change one of the person's own characters: any of its words, or whether it is shared. Its slug stays the same, so links to it keep working. */
    suspend fun updateCharacter(slug: String, name: String? = null, tagline: String? = null, description: String? = null, greeting: String? = null, look: String? = null, visibility: String? = null, pictureIds: List<String>? = null, rightsConfirmed: Boolean? = null): Character =
        transport.send(Character.serializer(), "PATCH", "/characters/${ApiTransport.escape(slug)}", query = emptyMap(), body = mapOf("name" to name?.let { JsonPrimitive(it) }, "tagline" to tagline?.let { JsonPrimitive(it) }, "description" to description?.let { JsonPrimitive(it) }, "greeting" to greeting?.let { JsonPrimitive(it) }, "look" to look?.let { JsonPrimitive(it) }, "visibility" to visibility?.let { JsonPrimitive(it) }, "picture_ids" to pictureIds?.let { JsonArray(it.map(::JsonPrimitive)) }, "rights_confirmed" to rightsConfirmed?.let { JsonPrimitive(it) }))

    /** Delete one of the person's own characters. What was made with it stays in the library. This can't be undone. */
    suspend fun deleteCharacter(slug: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/characters/${ApiTransport.escape(slug)}", query = emptyMap(), body = null)

    /** Report a shared character to the instance's operator, with a reason. */
    suspend fun reportCharacter(slug: String, reason: String, note: String? = null): CharacterReport =
        transport.send(CharacterReport.serializer(), "POST", "/characters/${ApiTransport.escape(slug)}/report", query = emptyMap(), body = mapOf("reason" to JsonPrimitive(reason), "note" to note?.let { JsonPrimitive(it) }))

    /** Block a shared character: it, and everything else by its author, is hidden from the person from now on. */
    suspend fun blockCharacter(slug: String): CharacterBlock =
        transport.send(CharacterBlock.serializer(), "POST", "/characters/${ApiTransport.escape(slug)}/block", query = emptyMap(), body = null)

    /** The user's plan, the plans and credit packs on offer, and what the payment provider supports. */
    suspend fun getAccount(): PlanAndCredits =
        transport.send(PlanAndCredits.serializer(), "GET", "/account", query = emptyMap(), body = null)

    /** The user's settings: asking before spending, default shape and length, Enter to send, memory, and adult content. */
    suspend fun getPreferences(): Preferences =
        transport.send(Preferences.serializer(), "GET", "/preferences", query = emptyMap(), body = null)

    /** Change some of the user's settings. A setting that doesn't exist, or a value one can't take, is refused. Adult content and the age confirmation can only be changed on the web, never from a phone. */
    suspend fun updatePreferences(confirmBeforeSpending: Boolean? = null, enterSends: Boolean? = null, defaultAspect: String? = null, defaultDuration: Double? = null, ageConfirmed: Boolean? = null, adultContent: Boolean? = null, memory: Boolean? = null, makeMemories: Boolean? = null): Preferences =
        transport.send(Preferences.serializer(), "PATCH", "/preferences", query = emptyMap(), body = mapOf("confirmBeforeSpending" to confirmBeforeSpending?.let { JsonPrimitive(it) }, "enterSends" to enterSends?.let { JsonPrimitive(it) }, "defaultAspect" to defaultAspect?.let { JsonPrimitive(it) }, "defaultDuration" to defaultDuration?.let { JsonPrimitive(it) }, "ageConfirmed" to ageConfirmed?.let { JsonPrimitive(it) }, "adultContent" to adultContent?.let { JsonPrimitive(it) }, "memory" to memory?.let { JsonPrimitive(it) }, "makeMemories" to makeMemories?.let { JsonPrimitive(it) }))

    /** Who can see a job on this instance: the instance operator and the compute operator, for each way of running it. Open to guests. */
    suspend fun getPrivacy(): PrivacyDescription =
        transport.send(PrivacyDescription.serializer(), "GET", "/privacy", query = emptyMap(), body = null)

    /** The user's balance and budget: what they were given, what they have used and what is left. */
    suspend fun getBalance(): CreditBalance =
        transport.send(CreditBalance.serializer(), "GET", "/balance", query = emptyMap(), body = null)

    /** The user's own jobs, newest first, with how each ended and what it cost. The cost is null until it is final. At most 100. */
    suspend fun listJobs(limit: JsonElement? = null): List<OwnJob> =
        transport.send(ListSerializer(OwnJob.serializer()), "GET", "/jobs", query = mapOf("limit" to limit?.let { it }), body = null)

    /** What the user has spent, by capability, and recent jobs. */
    suspend fun getUsage(): Usage =
        transport.send(Usage.serializer(), "GET", "/usage", query = emptyMap(), body = null)

    /** Open a real-time session, such as a live restyle of a camera. It stays open and is billed by the second until closed. */
    suspend fun openSession(app: String, prompt: String, destinationIds: List<String>? = null, record: Boolean? = null): LiveSession =
        transport.send(LiveSession.serializer(), "POST", "/sessions", query = emptyMap(), body = mapOf("app" to JsonPrimitive(app), "prompt" to JsonPrimitive(prompt), "destination_ids" to destinationIds?.let { JsonArray(it.map(::JsonPrimitive)) }, "record" to record?.let { JsonPrimitive(it) }))

    /** Change a running session's prompt without closing it. */
    suspend fun updateSession(id: String, prompt: String): LiveSession =
        transport.send(LiveSession.serializer(), "PATCH", "/sessions/${ApiTransport.escape(id)}", query = emptyMap(), body = mapOf("prompt" to JsonPrimitive(prompt)))

    /** Close a real-time session. */
    suspend fun closeSession(id: String): LiveSession =
        transport.send(LiveSession.serializer(), "DELETE", "/sessions/${ApiTransport.escape(id)}", query = emptyMap(), body = null)
}
