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

    /** The signed-in person: their name, email, balance, whether they run this instance and their role on its team. An app the owner runs may ask this, and an agent may not. */
    suspend fun getMe(): Me =
        transport.send(Me.serializer(), "GET", "/me", query = emptyMap(), body = null)

    /** Delete the signed-in person's account, on their own request: their phones are signed out, and their blocks and API keys forgotten. This can't be undone. */
    suspend fun deleteAccount(): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/me", query = emptyMap(), body = null)

    /** The workspaces the person can work in (their own first, each with their role, its balance where they may see it, and whose money it spends), which one is current, and invitations waiting, to answer with accept_invitation or decline_invitation. */
    suspend fun listAccounts(): AccountList =
        transport.send(AccountList.serializer(), "GET", "/accounts", query = emptyMap(), body = null)

    /** Join the workspace an invitation waiting for the person is for. A native app, or an app the owner runs, starts working in it at once. Answers with their accounts as they now stand. */
    suspend fun acceptInvitation(id: String): AccountList =
        transport.send(AccountList.serializer(), "POST", "/invitations/${ApiTransport.escape(id)}/accept", query = emptyMap(), body = null)

    /** Decline an invitation waiting for the person. Answers with their accounts, the invitation gone. */
    suspend fun declineInvitation(id: String): AccountList =
        transport.send(AccountList.serializer(), "POST", "/invitations/${ApiTransport.escape(id)}/decline", query = emptyMap(), body = null)

    /** From a native app or an app the owner runs: work in another of the person's workspaces. Everything the app then reads and makes is in that one. */
    suspend fun switchAccount(accountId: String): AccountList =
        transport.send(AccountList.serializer(), "POST", "/accounts/current", query = emptyMap(), body = mapOf("account_id" to JsonPrimitive(accountId)))

    /** List the phones and tablets signed in to the person's account, most recently used first. */
    suspend fun listDevices(): List<DeviceSession> =
        transport.send(ListSerializer(DeviceSession.serializer()), "GET", "/devices", query = emptyMap(), body = null)

    /** Sign one of the person's devices out. The app on it returns to signed out on its next request. */
    suspend fun revokeDevice(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/devices/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** List the ways the person can sign in: their passkeys, accounts elsewhere such as Google, and a password. `readable` is false when this instance can't ask its identity provider. Adding and removing one is done on the provider's own pages. */
    suspend fun listSignInMethods(): HeldSignInMethods =
        transport.send(HeldSignInMethods.serializer(), "GET", "/sign-in-methods", query = emptyMap(), body = null)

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

    /** Set the most one of the person's agents may spend in a calendar month (UTC), in a day (UTC), or both. Null takes a limit away, and one left out stays as it is. With a limit it can only make things whose price is known before they start. */
    suspend fun setAgentLimit(id: String, limitCredits: JsonElement? = null, dailyLimitCredits: JsonElement? = null): ConnectedAgent =
        transport.send(ConnectedAgent.serializer(), "PATCH", "/agents/${ApiTransport.escape(id)}", query = emptyMap(), body = mapOf("limit_credits" to limitCredits?.let { it }, "daily_limit_credits" to dailyLimitCredits?.let { it }))

    /** Disconnect one of the person's agents. It stops on its next request, and has to be connected again. */
    suspend fun disconnectAgent(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/agents/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** From Livepeer Studio: the API keys of the account in use, what every personal key here is held to, and until when a key can be made without confirming who it is again. */
    suspend fun listApiKeys(): OwnApiKeys =
        transport.send(OwnApiKeys.serializer(), "GET", "/keys", query = emptyMap(), body = null)

    /** From Livepeer Studio: make an API key for the account in use. Its person has to have confirmed it is them just before (`confirm_first`). The key itself is in this answer and never again. */
    suspend fun createApiKey(label: String, limitCredits: JsonElement? = null, dailyLimitCredits: JsonElement? = null, expiresAt: String? = null, models: List<String>? = null): CreatedApiKey =
        transport.send(CreatedApiKey.serializer(), "POST", "/keys", query = emptyMap(), body = mapOf("label" to JsonPrimitive(label), "limit_credits" to limitCredits?.let { it }, "daily_limit_credits" to dailyLimitCredits?.let { it }, "expires_at" to expiresAt?.let { JsonPrimitive(it) }, "models" to models?.let { JsonArray(it.map(::JsonPrimitive)) }))

    /** From Livepeer Studio: hand in the code from this instance's confirmation page (`/connect/approve` with `purpose=confirm`), which its person gets by signing in again. Keys can be made for a few minutes after it. */
    suspend fun confirmPerson(code: String, verifier: String): PersonConfirmed =
        transport.send(PersonConfirmed.serializer(), "POST", "/keys/confirm", query = emptyMap(), body = mapOf("code" to JsonPrimitive(code), "verifier" to JsonPrimitive(verifier)))

    /** From Livepeer Studio: change what one of the person's keys may spend, when it ends and which models it may run. What is left out stays as it is. */
    suspend fun changeApiKey(id: String, limitCredits: JsonElement? = null, dailyLimitCredits: JsonElement? = null, expiresAt: String? = null, models: List<String>? = null): ApiKey =
        transport.send(ApiKey.serializer(), "PATCH", "/keys/${ApiTransport.escape(id)}", query = emptyMap(), body = mapOf("limit_credits" to limitCredits?.let { it }, "daily_limit_credits" to dailyLimitCredits?.let { it }, "expires_at" to expiresAt?.let { JsonPrimitive(it) }, "models" to models?.let { JsonArray(it.map(::JsonPrimitive)) }))

    /** From Livepeer Studio: give one of the person's keys a new secret, which is in this answer and never again. Asks for the same confirmation as create_api_key. */
    suspend fun replaceApiKey(id: String, keepOld: Boolean? = null): CreatedApiKey =
        transport.send(CreatedApiKey.serializer(), "POST", "/keys/${ApiTransport.escape(id)}/replace", query = emptyMap(), body = mapOf("keep_old" to keepOld?.let { JsonPrimitive(it) }))

    /** From Livepeer Studio: stop one of the person's keys for good. */
    suspend fun revokeApiKey(id: String): ApiKey =
        transport.send(ApiKey.serializer(), "POST", "/keys/${ApiTransport.escape(id)}/revoke", query = emptyMap(), body = null)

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

    /** List the capabilities discovered on the network that this instance offers. With `place`, only those it offers in one part of its interface: what the agent can use in chat, what Create makes things with, real-time sessions for Live, or what can convert or export something in the library. Open to guests. */
    suspend fun listCapabilities(place: String? = null): List<Offering> =
        transport.send(ListSerializer(Offering.serializer()), "GET", "/offerings", query = mapOf("place" to place?.let { JsonPrimitive(it) }), body = null)

    /** List the model behind each capability on offer, with the most context it takes, where its runners say. Open to guests. */
    suspend fun listModels(): List<AppModel> =
        transport.send(ListSerializer(AppModel.serializer()), "GET", "/offerings/models", query = emptyMap(), body = null)

    /** List everything on offer as the interface's Models and Playground pages do: where each is used, what it costs the caller in credits, and a request to start from for one that a single request runs. Open to guests. */
    suspend fun listCatalogue(): List<CatalogueModel> =
        transport.send(ListSerializer(CatalogueModel.serializer()), "GET", "/offerings/catalogue", query = emptyMap(), body = null)

    /** Run any discovered capability with a request body of your own. */
    suspend fun runCapability(app: String, request: JsonElement? = null, customer: String? = null): CapabilityRun =
        transport.send(CapabilityRun.serializer(), "POST", "/run", query = emptyMap(), body = mapOf("app" to JsonPrimitive(app), "request" to request?.let { it }, "customer" to customer?.let { JsonPrimitive(it) }))

    /** What a run made with run_capability cost, by its job_id. `credits_final` is false until it has settled, which can take a minute: ask again. */
    suspend fun getRunCost(id: String): RunCost =
        transport.send(RunCost.serializer(), "GET", "/run/${ApiTransport.escape(id)}/cost", query = emptyMap(), body = null)

    /** List the studio's mediums (video, image, audio) as the interface shows them: each one's modes, with the capability each mode runs and whether it is on offer, and its shapes, lengths and resolutions. Open to guests. */
    suspend fun listStudioMediums(): List<StudioMedium> =
        transport.send(ListSerializer(StudioMedium.serializer()), "GET", "/studio", query = emptyMap(), body = null)

    /** What one result of a generation would cost, before starting it, and whether the balance covers it. To change a video, send its library id as source: the price depends on how long it is, and one the model can't take is refused here with why. `approximate` marks a price that depends on how long the job takes. Open to guests. */
    suspend fun quoteGeneration(kind: String, app: String, durationSeconds: Double? = null, resolution: String? = null, source: String? = null): Quote =
        transport.send(Quote.serializer(), "GET", "/generations/quote", query = mapOf("kind" to JsonPrimitive(kind), "app" to JsonPrimitive(app), "duration_seconds" to durationSeconds?.let { JsonPrimitive(it) }, "resolution" to resolution?.let { JsonPrimitive(it) }, "source" to source?.let { JsonPrimitive(it) }), body = null)

    /** Generate a video, image or audio clip. Returns a job to poll with get_generation. Refused when the balance doesn't cover it, and with too_many_in_progress when as many as the account may have are already in flight (four for a person, more for a shared key); nothing is charged for a refusal. Send your own operation_ref to make a retry safe: the same one starts, and charges for, one generation. A capability that works from an input takes it as a library item id (from search_library, or a finished generation's media_id): image-to-video takes first_frame, last_frame and up to three references; video-to-video and image-edit need a source and take one reference, or on a model that swaps people a photo of each new person, up to four, from left to right. A model that changes a video keeps its length, and list_studio_mediums says how long it may be and whether a reference is needed. A video it can't take is refused with input_unsuitable before anything is charged. */
    suspend fun createGeneration(kind: String, app: String, prompt: String, aspect: String? = null, durationSeconds: Double? = null, resolution: String? = null, negativePrompt: String? = null, firstFrame: String? = null, lastFrame: String? = null, references: List<String>? = null, source: String? = null, operationRef: String? = null, customer: String? = null): Generation =
        transport.send(Generation.serializer(), "POST", "/generations", query = emptyMap(), body = mapOf("kind" to JsonPrimitive(kind), "app" to JsonPrimitive(app), "prompt" to JsonPrimitive(prompt), "aspect" to aspect?.let { JsonPrimitive(it) }, "duration_seconds" to durationSeconds?.let { JsonPrimitive(it) }, "resolution" to resolution?.let { JsonPrimitive(it) }, "negative_prompt" to negativePrompt?.let { JsonPrimitive(it) }, "first_frame" to firstFrame?.let { JsonPrimitive(it) }, "last_frame" to lastFrame?.let { JsonPrimitive(it) }, "references" to references?.let { JsonArray(it.map(::JsonPrimitive)) }, "source" to source?.let { JsonPrimitive(it) }, "operation_ref" to operationRef?.let { JsonPrimitive(it) }, "customer" to customer?.let { JsonPrimitive(it) }))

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

    /** Show something the person made to everyone in their workspace, or take it back. Until it is shared only they can see it. */
    suspend fun shareMedia(id: String, shared: Boolean): MediaItem =
        transport.send(MediaItem.serializer(), "PATCH", "/library/${ApiTransport.escape(id)}", query = emptyMap(), body = mapOf("shared" to JsonPrimitive(shared)))

    /** Delete an item from the library. This can't be undone. */
    suspend fun deleteMedia(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/library/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** Report something made here, such as an offensive picture or video, to the people who run the instance. They can open that one result and the words it was made from until they have decided. A person can have 20 of their own open at once; one more is refused with too_many. From an app, send this when one of its users reports something, and follow the decision with get_result_report. As an agent, send it only when the person asks. */
    suspend fun reportResult(id: String, reason: String, note: String? = null, endUser: String? = null): ResultReport =
        transport.send(ResultReport.serializer(), "POST", "/library/${ApiTransport.escape(id)}/report", query = emptyMap(), body = mapOf("reason" to JsonPrimitive(reason), "note" to note?.let { JsonPrimitive(it) }, "end_user" to endUser?.let { JsonPrimitive(it) }))

    /** Report one of the agent's replies in a conversation, such as offensive words, to the people who run the instance. They can read that one reply and the message it answers until they have decided. A person can have 20 of their own open at once; one more is refused with too_many. Follow the decision with get_result_report. As an agent, send it only when the person asks. */
    suspend fun reportReply(id: String, messageId: String, reason: String, note: String? = null, text: String? = null, asked: String? = null, endUser: String? = null): ResultReport =
        transport.send(ResultReport.serializer(), "POST", "/conversations/${ApiTransport.escape(id)}/messages/${ApiTransport.escape(messageId)}/report", query = emptyMap(), body = mapOf("reason" to JsonPrimitive(reason), "note" to note?.let { JsonPrimitive(it) }, "text" to text?.let { JsonPrimitive(it) }, "asked" to asked?.let { JsonPrimitive(it) }, "end_user" to endUser?.let { JsonPrimitive(it) }))

    /** Follow a report you sent with report_result or report_reply. Its state is open until the people who run the instance decide, then dismissed, when they left the result as it is, or removed, when they deleted it here. If you kept a copy of a removed one, delete that too. */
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

    /** List characters to cast in a scene: the person's own, then those shared on the instance. Characters for adults only are listed only to someone on the web who switched adult content on. Open to guests. */
    suspend fun listCharacters(query: String? = null, scope: String? = null): List<Character> =
        transport.send(ListSerializer(Character.serializer()), "GET", "/characters", query = mapOf("query" to query?.let { JsonPrimitive(it) }, "scope" to scope?.let { JsonPrimitive(it) }), body = null)

    /** Create a character to cast in scenes. It is private unless shared with everyone in the workspace, or made public to everyone on the instance. */
    suspend fun createCharacter(name: String, description: String, greeting: String, tagline: String? = null, look: String? = null, visibility: String? = null, shared: Boolean? = null, mature: Boolean? = null, pictureIds: List<String>? = null, rightsConfirmed: Boolean? = null): Character =
        transport.send(Character.serializer(), "POST", "/characters", query = emptyMap(), body = mapOf("name" to JsonPrimitive(name), "description" to JsonPrimitive(description), "greeting" to JsonPrimitive(greeting), "tagline" to tagline?.let { JsonPrimitive(it) }, "look" to look?.let { JsonPrimitive(it) }, "visibility" to visibility?.let { JsonPrimitive(it) }, "shared" to shared?.let { JsonPrimitive(it) }, "mature" to mature?.let { JsonPrimitive(it) }, "picture_ids" to pictureIds?.let { JsonArray(it.map(::JsonPrimitive)) }, "rights_confirmed" to rightsConfirmed?.let { JsonPrimitive(it) }))

    /** One character: who they are, how they open and who made them. Open to guests. */
    suspend fun getCharacter(slug: String): Character =
        transport.send(Character.serializer(), "GET", "/characters/${ApiTransport.escape(slug)}", query = emptyMap(), body = null)

    /** Change one of the person's own characters: any of its words, or whether it is shared. Its slug stays the same, so links to it keep working. */
    suspend fun updateCharacter(slug: String, name: String? = null, tagline: String? = null, description: String? = null, greeting: String? = null, look: String? = null, visibility: String? = null, shared: Boolean? = null, mature: Boolean? = null, pictureIds: List<String>? = null, rightsConfirmed: Boolean? = null): Character =
        transport.send(Character.serializer(), "PATCH", "/characters/${ApiTransport.escape(slug)}", query = emptyMap(), body = mapOf("name" to name?.let { JsonPrimitive(it) }, "tagline" to tagline?.let { JsonPrimitive(it) }, "description" to description?.let { JsonPrimitive(it) }, "greeting" to greeting?.let { JsonPrimitive(it) }, "look" to look?.let { JsonPrimitive(it) }, "visibility" to visibility?.let { JsonPrimitive(it) }, "shared" to shared?.let { JsonPrimitive(it) }, "mature" to mature?.let { JsonPrimitive(it) }, "picture_ids" to pictureIds?.let { JsonArray(it.map(::JsonPrimitive)) }, "rights_confirmed" to rightsConfirmed?.let { JsonPrimitive(it) }))

    /** Delete one of the person's own characters. What was made with it stays in the library. This can't be undone. */
    suspend fun deleteCharacter(slug: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/characters/${ApiTransport.escape(slug)}", query = emptyMap(), body = null)

    /** Report a shared character to the instance's operator, with a reason. */
    suspend fun reportCharacter(slug: String, reason: String, note: String? = null): CharacterReport =
        transport.send(CharacterReport.serializer(), "POST", "/characters/${ApiTransport.escape(slug)}/report", query = emptyMap(), body = mapOf("reason" to JsonPrimitive(reason), "note" to note?.let { JsonPrimitive(it) }))

    /** Block a shared character: it, and everything else by its author, is hidden from the person from now on. */
    suspend fun blockCharacter(slug: String): CharacterBlock =
        transport.send(CharacterBlock.serializer(), "POST", "/characters/${ApiTransport.escape(slug)}/block", query = emptyMap(), body = null)

    /** Call a character, by voice or on video. It is billed by the second until it is ended. */
    suspend fun startCall(slug: String, mode: String? = null): CharacterCall =
        transport.send(CharacterCall.serializer(), "POST", "/characters/${ApiTransport.escape(slug)}/calls", query = emptyMap(), body = mapOf("mode" to mode?.let { JsonPrimitive(it) }))

    /** End a call with a character. */
    suspend fun endCall(id: String): CharacterCall =
        transport.send(CharacterCall.serializer(), "DELETE", "/calls/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** The user's plan, the plans and credit packs on offer, and what the payment provider supports. */
    suspend fun getAccount(): PlanAndCredits =
        transport.send(PlanAndCredits.serializer(), "GET", "/account", query = emptyMap(), body = null)

    /** Buy a credit pack, from get_account, for the account the person is working in. In a workspace only its owner may. */
    suspend fun buyCreditPack(packId: String, operationRef: String): CreditBalance =
        transport.send(CreditBalance.serializer(), "POST", "/account/packs", query = emptyMap(), body = mapOf("pack_id" to JsonPrimitive(packId), "operation_ref" to JsonPrimitive(operationRef)))

    /** Buy an amount of credit of the person's own choosing, within the range get_account gives. */
    suspend fun buyCredits(amount: String, currency: String, operationRef: String): CreditBalance =
        transport.send(CreditBalance.serializer(), "POST", "/account/credits", query = emptyMap(), body = mapOf("amount" to JsonPrimitive(amount), "currency" to JsonPrimitive(currency), "operation_ref" to JsonPrimitive(operationRef)))

    /** Buy credits by card, where get_account says by_card. Answers with the address of a page of Stripe's to pay on. The person comes back to return_path with card_payment, the purchase's id, in it. */
    suspend fun startPurchase(amount: String, currency: String, returnPath: String, operationRef: String): PurchasePage =
        transport.send(PurchasePage.serializer(), "POST", "/account/purchases", query = emptyMap(), body = mapOf("amount" to JsonPrimitive(amount), "currency" to JsonPrimitive(currency), "return_path" to JsonPrimitive(returnPath), "operation_ref" to JsonPrimitive(operationRef)))

    /** Where one of the person's own purchases by card has got to. Its credits are there once it is added. */
    suspend fun getPurchase(id: String): CreditPurchase =
        transport.send(CreditPurchase.serializer(), "GET", "/account/purchases/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** Choose or switch the plan of the account the person is working in, or cancel it with null. Answers with the account as it then stands. */
    suspend fun changePlan(planId: String? = null): PlanAndCredits =
        transport.send(PlanAndCredits.serializer(), "PUT", "/account/plan", query = emptyMap(), body = mapOf("plan_id" to planId?.let { JsonPrimitive(it) }))

    /** Who to ask for a larger budget, where the instance's owner pays. Nobody on an instance that sells, or for someone on the team that runs it. */
    suspend fun listOwners(): List<InstanceOwner> =
        transport.send(ListSerializer(InstanceOwner.serializer()), "GET", "/owners", query = emptyMap(), body = null)

    /** Make a workspace, which the person then owns. An app starts working in it at once. Answers with their accounts as they now stand. */
    suspend fun createWorkspace(name: String): AccountList =
        transport.send(AccountList.serializer(), "POST", "/workspaces", query = emptyMap(), body = mapOf("name" to JsonPrimitive(name)))

    /** The workspace the person is working in: its members, each with their role and what they used, and invitations waiting, as the person's role lets them see it. */
    suspend fun getWorkspace(): WorkspaceDetail =
        transport.send(WorkspaceDetail.serializer(), "GET", "/workspace", query = emptyMap(), body = null)

    /** Rename the workspace the person is working in. */
    suspend fun renameWorkspace(name: String): Workspace =
        transport.send(Workspace.serializer(), "PATCH", "/workspace", query = emptyMap(), body = mapOf("name" to JsonPrimitive(name)))

    /** Make a link that lets someone join the workspace, once, within 7 days. With an email address, only an account with that address can use it, and asking again renews it. */
    suspend fun inviteMember(role: String, email: String? = null): WorkspaceInvitation =
        transport.send(WorkspaceInvitation.serializer(), "POST", "/workspace/invitations", query = emptyMap(), body = mapOf("role" to JsonPrimitive(role), "email" to email?.let { JsonPrimitive(it) }))

    /** Withdraw an invitation to the workspace. */
    suspend fun revokeInvitation(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/workspace/invitations/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** Make a member of the workspace an admin, or an admin a member. */
    suspend fun setMemberRole(id: String, role: String): WorkspaceMember =
        transport.send(WorkspaceMember.serializer(), "PATCH", "/workspace/members/${ApiTransport.escape(id)}", query = emptyMap(), body = mapOf("role" to JsonPrimitive(role)))

    /** Remove someone from the workspace. */
    suspend fun removeMember(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/workspace/members/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** Set the most a member may spend from the workspace in a calendar month (UTC), or take the limit away. The owner has none. */
    suspend fun setMemberLimit(id: String, credits: JsonElement? = null): WorkspaceDetail =
        transport.send(WorkspaceDetail.serializer(), "PUT", "/workspace/members/${ApiTransport.escape(id)}/limit", query = emptyMap(), body = mapOf("credits" to credits?.let { it }))

    /** Make another member the workspace's owner. The person becomes an admin. */
    suspend fun transferWorkspace(userId: String): Workspace =
        transport.send(Workspace.serializer(), "POST", "/workspace/transfer", query = emptyMap(), body = mapOf("user_id" to JsonPrimitive(userId)))

    /** Leave the workspace the person is working in. An app goes back to their own. Answers with their accounts as they now stand. */
    suspend fun leaveWorkspace(): AccountList =
        transport.send(AccountList.serializer(), "POST", "/workspace/leave", query = emptyMap(), body = null)

    /** What the workspace used, by member and by API key. For its owner and admins. */
    suspend fun getMemberUsage(): List<MemberUsageRow> =
        transport.send(ListSerializer(MemberUsageRow.serializer()), "GET", "/workspace/usage", query = emptyMap(), body = null)

    /** The user's settings: asking before spending, default shape and length, Enter to send, memory, and adult content. */
    suspend fun getPreferences(): Preferences =
        transport.send(Preferences.serializer(), "GET", "/preferences", query = emptyMap(), body = null)

    /** Change some of the user's settings. A setting that doesn't exist, or a value one can't take, is refused. Adult content and the age confirmation can only be changed on the web, never from a phone. */
    suspend fun updatePreferences(confirmBeforeSpending: Boolean? = null, enterSends: Boolean? = null, defaultAspect: String? = null, defaultDuration: Double? = null, ageConfirmed: Boolean? = null, adultContent: Boolean? = null, memory: Boolean? = null, makeMemories: Boolean? = null): Preferences =
        transport.send(Preferences.serializer(), "PATCH", "/preferences", query = emptyMap(), body = mapOf("confirmBeforeSpending" to confirmBeforeSpending?.let { JsonPrimitive(it) }, "enterSends" to enterSends?.let { JsonPrimitive(it) }, "defaultAspect" to defaultAspect?.let { JsonPrimitive(it) }, "defaultDuration" to defaultDuration?.let { JsonPrimitive(it) }, "ageConfirmed" to ageConfirmed?.let { JsonPrimitive(it) }, "adultContent" to adultContent?.let { JsonPrimitive(it) }, "memory" to memory?.let { JsonPrimitive(it) }, "makeMemories" to makeMemories?.let { JsonPrimitive(it) }))

    /** Who can see a job on this instance: the instance operator and the compute operator, for each way of running it. Open to guests. */
    suspend fun getPrivacy(): PrivacyDescription =
        transport.send(PrivacyDescription.serializer(), "GET", "/privacy", query = emptyMap(), body = null)

    /** The user's balance and budget: what they were given, what they have used and what is left. Only the owner and admins of a workspace are told. For anyone else `withheld` is true and the amounts are zero. */
    suspend fun getBalance(): CreditBalance =
        transport.send(CreditBalance.serializer(), "GET", "/balance", query = emptyMap(), body = null)

    /** The user's own jobs, newest first, with how each ended and what it cost. The cost is null until it is final. At most 100. */
    suspend fun listJobs(limit: JsonElement? = null): List<OwnJob> =
        transport.send(ListSerializer(OwnJob.serializer()), "GET", "/jobs", query = mapOf("limit" to limit?.let { it }), body = null)

    /** What the user has spent, by capability, and recent jobs. */
    suspend fun getUsage(): Usage =
        transport.send(Usage.serializer(), "GET", "/usage", query = emptyMap(), body = null)

    /** With a shared key: what each of your customers cost, for the ones you named with `customer`, most first. `customer` is null for what you ran without naming one. `cost_usd` is what the network was paid; `pending` counts jobs whose cost isn't final and so isn't in it. Without from, the 30 days before until. Jobs from before `since` were never counted. */
    suspend fun getCustomerCosts(from: String? = null, until: String? = null): CustomerCosts =
        transport.send(CustomerCosts.serializer(), "GET", "/usage/customers", query = mapOf("from" to from?.let { JsonPrimitive(it) }, "until" to until?.let { JsonPrimitive(it) }), body = null)

    /** With a shared key: take one of your customers' ids off everything kept here for this key. What they cost stays, under no customer. `deleted` is false when nothing had it. */
    suspend fun forgetCustomer(customer: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/usage/customers/${ApiTransport.escape(customer)}", query = emptyMap(), body = null)

    /** Open a real-time session, such as a live restyle of a camera. It stays open and is billed by the second until closed. */
    suspend fun openSession(app: String, prompt: String, source: String? = null, destinationIds: List<String>? = null, record: Boolean? = null): LiveSession =
        transport.send(LiveSession.serializer(), "POST", "/sessions", query = emptyMap(), body = mapOf("app" to JsonPrimitive(app), "prompt" to JsonPrimitive(prompt), "source" to source?.let { JsonPrimitive(it) }, "destination_ids" to destinationIds?.let { JsonArray(it.map(::JsonPrimitive)) }, "record" to record?.let { JsonPrimitive(it) }))

    /** Change a running session's prompt without closing it. */
    suspend fun updateSession(id: String, prompt: String): LiveSession =
        transport.send(LiveSession.serializer(), "PATCH", "/sessions/${ApiTransport.escape(id)}", query = emptyMap(), body = mapOf("prompt" to JsonPrimitive(prompt)))

    /** Close a real-time session. */
    suspend fun closeSession(id: String): LiveSession =
        transport.send(LiveSession.serializer(), "DELETE", "/sessions/${ApiTransport.escape(id)}", query = emptyMap(), body = null)

    /** The latest reading of a running session's output: its bitrate, frames and delay. */
    suspend fun getSessionHealth(id: String): LiveHealth =
        transport.send(LiveHealth.serializer(), "GET", "/sessions/${ApiTransport.escape(id)}/health", query = emptyMap(), body = null)

    /** List the looks the person saved for Live. */
    suspend fun listLiveLooks(): List<LiveLook> =
        transport.send(ListSerializer(LiveLook.serializer()), "GET", "/live/looks", query = emptyMap(), body = null)

    /** Save a look for Live, to switch to while on air. */
    suspend fun saveLiveLook(name: String, prompt: String): LiveLook =
        transport.send(LiveLook.serializer(), "POST", "/live/looks", query = emptyMap(), body = mapOf("name" to JsonPrimitive(name), "prompt" to JsonPrimitive(prompt)))

    /** List where the person's streams can be sent. A stream key is never given back, only its last four characters. */
    suspend fun listLiveDestinations(): List<LiveDestination> =
        transport.send(ListSerializer(LiveDestination.serializer()), "GET", "/live/destinations", query = emptyMap(), body = null)

    /** Add somewhere to send a stream. */
    suspend fun addLiveDestination(platform: String, label: String, url: String, streamKey: String): LiveDestination =
        transport.send(LiveDestination.serializer(), "POST", "/live/destinations", query = emptyMap(), body = mapOf("platform" to JsonPrimitive(platform), "label" to JsonPrimitive(label), "url" to JsonPrimitive(url), "stream_key" to JsonPrimitive(streamKey)))

    /** Remove somewhere streams can be sent. */
    suspend fun removeLiveDestination(id: String): Deleted =
        transport.send(Deleted.serializer(), "DELETE", "/live/destinations/${ApiTransport.escape(id)}", query = emptyMap(), body = null)
}
