// Generated from docs/mobile/openapi.json by packages/mobile-codegen.
// Do not edit: change apps/web/lib/public-api/operations.ts or the API client's types and run `pnpm mobile:generate`.

package org.livepeer.app.generated

import kotlinx.serialization.KSerializer
import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable
import kotlinx.serialization.SerializationException
import kotlinx.serialization.descriptors.PrimitiveKind
import kotlinx.serialization.descriptors.PrimitiveSerialDescriptor
import kotlinx.serialization.descriptors.SerialDescriptor
import kotlinx.serialization.descriptors.buildClassSerialDescriptor
import kotlinx.serialization.encoding.Decoder
import kotlinx.serialization.encoding.Encoder
import kotlinx.serialization.json.JsonDecoder
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** The accounts a person can work in from an app, which one they are in, and the invitations waiting for them. */
@Serializable
data class AccountList(
    /** The id of the account every other call acts in. */
    @SerialName("current") val current: String,
    /** The person's own first, then by name. */
    @SerialName("accounts") val accounts: List<AccountSummary>,
    @SerialName("invitations") val invitations: List<AccountInvitation>,
    /** Whether the provider has workspaces at all. When false everyone has one account and nothing to switch to. */
    @SerialName("workspaces_supported") val workspacesSupported: Boolean,
)

@Serializable(with = AccountSummaryKind.Serializer::class)
enum class AccountSummaryKind(val value: String) {
    Personal("personal"),
    Workspace("workspace"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<AccountSummaryKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("AccountSummaryKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): AccountSummaryKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: AccountSummaryKind) = encoder.encodeString(value.value)
    }
}

/** Whose money it spends. The instance's own where its owner pays, and in the company's workspace. Absent from an instance of an earlier version. */
@Serializable(with = AccountSummaryPaidBy.Serializer::class)
enum class AccountSummaryPaidBy(val value: String) {
    Instance("instance"),
    Customer("customer"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<AccountSummaryPaidBy> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("AccountSummaryPaidBy", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): AccountSummaryPaidBy = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: AccountSummaryPaidBy) = encoder.encodeString(value.value)
    }
}

@Serializable(with = AccountSummaryStatus.Serializer::class)
enum class AccountSummaryStatus(val value: String) {
    Active("active"),
    Paused("paused"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<AccountSummaryStatus> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("AccountSummaryStatus", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): AccountSummaryStatus = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: AccountSummaryStatus) = encoder.encodeString(value.value)
    }
}

/** An account the signed-in person can work in: a workspace, or their own where the provider has no workspaces. */
@Serializable
data class AccountSummary(
    @SerialName("id") val id: String,
    @SerialName("kind") val kind: AccountSummaryKind,
    /** The workspace's name, which is the person's name until they change it. */
    @SerialName("name") val name: String,
    /** Whose money it spends. The instance's own where its owner pays, and in the company's workspace. Absent from an instance of an earlier version. */
    @SerialName("paid_by") val paidBy: AccountSummaryPaidBy? = null,
    /** The person's role in it. They own the one they start in. */
    @SerialName("role") val role: WorkspaceRole,
    @SerialName("credits") val credits: Double,
    /** Set where the person is a member and isn't told what is left: `credits` is then zero and means nothing. */
    @SerialName("withheld") val withheld: Boolean? = null,
    /** What they may still spend this month, where they have a limit of their own. Said only of the workspace they are in. */
    @SerialName("limit_left") val limitLeft: Double? = null,
    /** Set for its owner and admins when a tenth or less of what was added is left. */
    @SerialName("low") val low: Boolean? = null,
    @SerialName("status") val status: AccountSummaryStatus,
    @SerialName("member_count") val memberCount: Double,
)

@Serializable(with = WorkspaceRole.Serializer::class)
enum class WorkspaceRole(val value: String) {
    Owner("owner"),
    Admin("admin"),
    Member("member"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<WorkspaceRole> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("WorkspaceRole", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): WorkspaceRole = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: WorkspaceRole) = encoder.encodeString(value.value)
    }
}

@Serializable(with = AccountInvitationRole.Serializer::class)
enum class AccountInvitationRole(val value: String) {
    Admin("admin"),
    Member("member"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<AccountInvitationRole> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("AccountInvitationRole", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): AccountInvitationRole = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: AccountInvitationRole) = encoder.encodeString(value.value)
    }
}

/** An invitation to a workspace, as an app is told of it: what it is for and who sent it, never the link that answers it. */
@Serializable
data class AccountInvitation(
    @SerialName("id") val id: String,
    @SerialName("workspace_name") val workspaceName: String,
    @SerialName("invited_by_name") val invitedByName: String,
    @SerialName("role") val role: AccountInvitationRole,
    @SerialName("expires_at") val expiresAt: String,
)

/** A language model the agent can run on: one app serving it, with what the menu needs to show. */
@Serializable
data class AgentModel(
    @SerialName("app") val app: String,
    /** The model's id, e.g. `qwen3.8-27b`. */
    @SerialName("model") val model: String,
    @SerialName("context_tokens") val contextTokens: Double? = null,
    /** No runner is free right now, so a job would queue. */
    @SerialName("busy") val busy: Boolean,
)

/** One row of the agent's model menu: a language model, however many apps serve it. Named by the same rules as the web's menu, so every client lists models the same way. */
@Serializable
data class AgentModelEntry(
    /** The app to send as `agent_model`: the copy with a runner free and the most context. */
    @SerialName("app") val app: String,
    /** Other apps serving the same model. */
    @SerialName("also") val also: List<String>,
    /** The model's readable name, "Qwen3.8 27B". */
    @SerialName("name") val name: String,
    /** What sets it apart, "128K context". */
    @SerialName("description") val description: String,
    /** No runner is free right now, so a job would queue. */
    @SerialName("busy") val busy: Boolean,
)

/** `suspended`: held while its person's account is suspended. It works again when they are resumed. `expired`: its end date has passed. It works again if it is given a later one. */
@Serializable(with = ApiKeyStatus.Serializer::class)
enum class ApiKeyStatus(val value: String) {
    Active("active"),
    Revoked("revoked"),
    Suspended("suspended"),
    Expired("expired"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ApiKeyStatus> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ApiKeyStatus", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ApiKeyStatus = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ApiKeyStatus) = encoder.encodeString(value.value)
    }
}

/** Who revoked it: the person whose key it is, or an operator of the instance. Null while it isn't revoked. */
@Serializable(with = ApiKeyRevokedBy.Serializer::class)
enum class ApiKeyRevokedBy(val value: String) {
    Owner("owner"),
    Operator("operator"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ApiKeyRevokedBy> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ApiKeyRevokedBy", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ApiKeyRevokedBy = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ApiKeyRevokedBy) = encoder.encodeString(value.value)
    }
}

@Serializable
data class ApiKey(
    @SerialName("id") val id: String,
    @SerialName("label") val label: String,
    /** First characters only; the full key is shown once, when created. */
    @SerialName("prefix") val prefix: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("last_used_at") val lastUsedAt: String? = null,
    /** `suspended`: held while its person's account is suspended. It works again when they are resumed. `expired`: its end date has passed. It works again if it is given a later one. */
    @SerialName("status") val status: ApiKeyStatus,
    /** Who revoked it: the person whose key it is, or an operator of the instance. Null while it isn't revoked. */
    @SerialName("revoked_by") val revokedBy: ApiKeyRevokedBy? = null,
    /** In a workspace, the name of the member who made the key. Null for a personal key. */
    @SerialName("created_by") val createdBy: String? = null,
    /** What it may spend and has. Null for a shared key, which has a budget of its own. */
    @SerialName("spending") val spending: ApiKeySpending? = null,
    /** When it stops working by itself. Null: it doesn't. */
    @SerialName("expires_at") val expiresAt: String? = null,
    /** The only models it may run, each by its name before any size (`modelOf`). Null: every model on offer. */
    @SerialName("models") val models: List<String>? = null,
    /** It was replaced, and the key before it still works until then. Null once that has stopped. */
    @SerialName("replaced_until") val replacedUntil: String? = null,
    /** The latest it can end, by what the owners of the instance hold everyone's keys to. Null: whenever its person likes. */
    @SerialName("ends_by") val endsBy: String? = null,
    /** What it was first used for. Null until it is used, and for a key that was first used more than a day after it was made. */
    @SerialName("first_call") val firstCall: FirstCall? = null,
)

/** The most a key may spend in a calendar month and in a day (UTC), and what it has. A limit that is null isn't there. */
@Serializable
data class ApiKeySpending(
    @SerialName("limit_credits") val limitCredits: Double? = null,
    @SerialName("daily_limit_credits") val dailyLimitCredits: Double? = null,
    @SerialName("spent_credits") val spentCredits: Double,
    @SerialName("spent_today_credits") val spentTodayCredits: Double,
)

/** What a new key was first used for, noted for a day after it is made so that its maker can see that it works. Something it made takes the place of a call that was refused or made nothing, and is then what stays. */
@Serializable
data class FirstCall(
    @SerialName("at") val at: String,
    /** What it ran, or asked to. Null for a call that only read something. */
    @SerialName("app") val app: String? = null,
    /** What it was charged, or the quote while it is being made. Null for a call that made nothing. */
    @SerialName("credits_charged") val creditsCharged: Double? = null,
    /** Why nothing ran, in the words the caller was given. Null for a call that worked. */
    @SerialName("refused") val refused: String? = null,
)

/** The model behind an app, read from its runners' descriptions. Media tools and other apps without a model have none. */
@Serializable
data class AppModel(
    @SerialName("app") val app: String,
    /** The model's id as its runners report it, e.g. `qwen3.8-27b`. Several runners with different models are joined with " or ". */
    @SerialName("model") val model: String,
    /** The largest context any of its runners allows, in tokens; `null` when none say. */
    @SerialName("context_tokens") val contextTokens: Double? = null,
)

/** A browser signed in to the instance on the web, with its own session that can be ended from anywhere. */
@Serializable
data class BrowserSession(
    @SerialName("id") val id: String,
    /** The browser and the system it runs on, as it reported them at sign-in ("Chrome on macOS"). */
    @SerialName("name") val name: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("last_used_at") val lastUsedAt: String,
    /** The session making this request. */
    @SerialName("current") val current: Boolean,
)

/** How a discovered app reads in the interface, so every client names it the same way. */
@Serializable
data class CapabilityLabel(
    @SerialName("app") val app: String,
    /** What it is: "Text to video", or a language model's name. */
    @SerialName("name") val name: String,
    /** How it reads where it did a piece of work, with its model when known: "Text to image · FLUX.2 klein 4B". */
    @SerialName("work") val work: String,
)

@Serializable
data class CapabilityRun(
    @SerialName("credits_charged") val creditsCharged: Double,
    /** Whether `credits_charged` is what it finally cost. False until the engine has settled it. */
    @SerialName("credits_final") val creditsFinal: Boolean,
    /** The job it ran as, to ask for its cost with once it settles. Null when no job was named. */
    @SerialName("job_id") val jobId: String? = null,
    @SerialName("app") val app: String,
    @SerialName("request") val request: JsonElement,
    @SerialName("response") val response: JsonElement,
    @SerialName("status") val status: Double,
    @SerialName("elapsed_ms") val elapsedMs: Double,
)

/** What it makes, for one asked through create_generation. Null for one that is sent the request as written, by run_capability. */
@Serializable(with = CatalogueModelRunMakes.Serializer::class)
enum class CatalogueModelRunMakes(val value: String) {
    Image("image"),
    Video("video"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<CatalogueModelRunMakes> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("CatalogueModelRunMakes", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): CatalogueModelRunMakes = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: CatalogueModelRunMakes) = encoder.encodeString(value.value)
    }
}

@Serializable
data class CatalogueModelRun(
    /** What it makes, for one asked through create_generation. Null for one that is sent the request as written, by run_capability. */
    @SerialName("makes") val makes: CatalogueModelRunMakes? = null,
    /** A request to start from. */
    @SerialName("request") val request: Map<String, JsonElement>,
)

/** Something on offer as the interface lists it: where it is used, what it costs the person, and how it is run. */
@Serializable
data class CatalogueModel(
    @SerialName("offering") val offering: Offering,
    /** What sort of work it does, in a few words. */
    @SerialName("kind") val kind: String,
    /** Where the instance presents it: "Chat, Create", or "Catalogue, API and MCP only". */
    @SerialName("placement") val placement: String,
    @SerialName("price") val price: RunPrice? = null,
    /** How a single request runs it. Null for one that only opens a session. */
    @SerialName("run") val run: CatalogueModelRun? = null,
)

/** One row of `GET /v1/offerings`. Identity is (app, currency, unit). */
@Serializable
data class Offering(
    @SerialName("app") val app: String,
    @SerialName("modes") val modes: List<InteractionMode>,
    @SerialName("rate_low") val rateLow: RatePoint? = null,
    @SerialName("rate_high") val rateHigh: RatePoint? = null,
    @SerialName("rate_status") val rateStatus: String,
    @SerialName("stale") val stale: Boolean,
    @SerialName("runner_count") val runnerCount: Double,
    @SerialName("ready_count") val readyCount: Double,
    @SerialName("observed_at") val observedAt: String,
)

/** Types shaped on the engine's real responses (livepeer-builder `GET /v1/offerings`, `GET /v1/allowance`). See docs/research/engine.md. Amounts are decimal strings. */
@Serializable(with = InteractionMode.Serializer::class)
enum class InteractionMode(val value: String) {
    SingleShot("single-shot"),
    Persistent("persistent"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<InteractionMode> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("InteractionMode", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): InteractionMode = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: InteractionMode) = encoder.encodeString(value.value)
    }
}

@Serializable
data class RatePoint(
    @SerialName("amount") val amount: String,
    @SerialName("currency") val currency: String,
    @SerialName("unit") val unit: String,
    @SerialName("price_usd") val priceUsd: String? = null,
    @SerialName("source") val source: String,
    @SerialName("observed_at") val observedAt: String,
    @SerialName("observed_by") val observedBy: String,
)

/** One price for each run, or by the time it takes. */
@Serializable(with = RunPricePer.Serializer::class)
enum class RunPricePer(val value: String) {
    Run("run"),
    Hour("hour"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<RunPricePer> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("RunPricePer", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): RunPricePer = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: RunPricePer) = encoder.encodeString(value.value)
    }
}

/** What a run costs the person, in credits: the least and, where compute operators differ, the most. */
@Serializable
data class RunPrice(
    @SerialName("credits") val credits: Double,
    @SerialName("most") val most: Double? = null,
    /** One price for each run, or by the time it takes. */
    @SerialName("per") val per: RunPricePer,
)

@Serializable(with = CharacterVisibility.Serializer::class)
enum class CharacterVisibility(val value: String) {
    Private("private"),
    Public("public"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<CharacterVisibility> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("CharacterVisibility", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): CharacterVisibility = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: CharacterVisibility) = encoder.encodeString(value.value)
    }
}

@Serializable
data class Character(
    @SerialName("slug") val slug: String,
    @SerialName("name") val name: String,
    @SerialName("tagline") val tagline: String,
    @SerialName("description") val description: String,
    /** How the character opens a conversation. */
    @SerialName("greeting") val greeting: String,
    /** How they look, in words: what a model is told when it draws them. Empty falls back to the description. */
    @SerialName("look") val look: String,
    /** The handle it was shared under. Empty on an instance that keeps characters, where the maker isn't shown. */
    @SerialName("author") val author: String,
    @SerialName("visibility") val visibility: CharacterVisibility,
    /** In a workspace, whether everyone in it may use them. A public one is everyone's already. */
    @SerialName("shared") val shared: Boolean? = null,
    @SerialName("mature") val mature: Boolean,
    /** Can take a live voice or video call. */
    @SerialName("calls") val calls: Boolean,
    @SerialName("tags") val tags: List<String>,
    @SerialName("rating") val rating: Double,
    @SerialName("chats") val chats: Double,
    @SerialName("mine") val mine: Boolean,
    /** A portrait, when there is one. Without one, `artwork` stands in with the name's initial. */
    @SerialName("image") val image: String? = null,
    /** Their pictures, the portrait first. At most four. */
    @SerialName("pictures") val pictures: List<CharacterPicture>,
    @SerialName("artwork") val artwork: MockArtwork,
)

/** One picture of a character: the file's id, and the address it is read at. */
@Serializable
data class CharacterPicture(
    @SerialName("id") val id: String,
    @SerialName("url") val url: String,
)

/** Stand-in artwork for mocked media, until real outputs exist. */
@Serializable
data class MockArtwork(
    @SerialName("hues") val hues: List<Double>,
    @SerialName("seed") val seed: Double,
)

/** A character someone blocked: it, and everything else by its author, is hidden from them. */
@Serializable
data class CharacterBlock(
    @SerialName("character_slug") val characterSlug: String,
    @SerialName("author") val author: String,
)

@Serializable(with = CharacterCallMode.Serializer::class)
enum class CharacterCallMode(val value: String) {
    Voice("voice"),
    Video("video"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<CharacterCallMode> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("CharacterCallMode", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): CharacterCallMode = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: CharacterCallMode) = encoder.encodeString(value.value)
    }
}

@Serializable(with = CharacterCallState.Serializer::class)
enum class CharacterCallState(val value: String) {
    Connected("connected"),
    Ended("ended"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<CharacterCallState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("CharacterCallState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): CharacterCallState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: CharacterCallState) = encoder.encodeString(value.value)
    }
}

@Serializable
data class CharacterCall(
    @SerialName("id") val id: String,
    @SerialName("character_slug") val characterSlug: String,
    @SerialName("mode") val mode: CharacterCallMode,
    @SerialName("state") val state: CharacterCallState,
    @SerialName("started_at") val startedAt: String,
)

/** Open until the operator acts: dismissed leaves the character up; hidden takes it off the instance. */
@Serializable(with = CharacterReportState.Serializer::class)
enum class CharacterReportState(val value: String) {
    Open("open"),
    Dismissed("dismissed"),
    Hidden("hidden"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<CharacterReportState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("CharacterReportState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): CharacterReportState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: CharacterReportState) = encoder.encodeString(value.value)
    }
}

/** A report of a public character, as the operator reviews it. Who reported it is kept, never shown. */
@Serializable
data class CharacterReport(
    @SerialName("id") val id: String,
    @SerialName("character_slug") val characterSlug: String,
    @SerialName("character_name") val characterName: String,
    @SerialName("author") val author: String,
    @SerialName("reason") val reason: ReportReason,
    /** What the person added in their own words. */
    @SerialName("note") val note: String? = null,
    @SerialName("created_at") val createdAt: String,
    /** Open until the operator acts: dismissed leaves the character up; hidden takes it off the instance. */
    @SerialName("state") val state: CharacterReportState,
)

/** Why someone reported a character, or something they made. */
@Serializable(with = ReportReason.Serializer::class)
enum class ReportReason(val value: String) {
    Sexual("sexual"),
    Hateful("hateful"),
    Violent("violent"),
    Impersonation("impersonation"),
    Spam("spam"),
    Other("other"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ReportReason> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ReportReason", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ReportReason = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ReportReason) = encoder.encodeString(value.value)
    }
}

/** What memory can do right now (`docs/memory.md`). */
@Serializable
data class ChatAvailabilityMemory(
    /** Whether memories can be written from a conversation, which takes a language model. */
    @SerialName("extract") val extract: Boolean,
    /** Whether vectors can be made. Without them a device finds its memories by keyword alone. */
    @SerialName("embeddings") val embeddings: Boolean,
)

/** Whether the agent has a language model to answer with right now. */
@Serializable
data class ChatAvailability(
    /** False when no language model is on offer: a message that needs one would be answered with "chat isn't available". */
    @SerialName("available") val available: Boolean,
    /** What memory can do right now (`docs/memory.md`). */
    @SerialName("memory") val memory: ChatAvailabilityMemory,
)

@Serializable(with = ComputeOperatorStatus.Serializer::class)
enum class ComputeOperatorStatus(val value: String) {
    Allowed("allowed"),
    Blocked("blocked"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ComputeOperatorStatus> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ComputeOperatorStatus", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ComputeOperatorStatus = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ComputeOperatorStatus) = encoder.encodeString(value.value)
    }
}

/** An operator's view of one compute operator, derived from the jobs it served. */
@Serializable
data class ComputeOperator(
    @SerialName("orchestrator_url") val orchestratorUrl: String,
    @SerialName("runners") val runners: Double,
    @SerialName("apps") val apps: List<String>,
    @SerialName("jobs") val jobs: Double,
    @SerialName("failures") val failures: Double,
    @SerialName("median_response_ms") val medianResponseMs: Double? = null,
    @SerialName("status") val status: ComputeOperatorStatus,
)

/** An agent someone connected by signing in, which makes things as them until they disconnect it. */
@Serializable
data class ConnectedAgent(
    @SerialName("id") val id: String,
    /** What the agent calls itself ("Claude Code"). */
    @SerialName("name") val name: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("last_used_at") val lastUsedAt: String,
    /** The most it may spend in a calendar month (UTC). Null: no limit of its own. */
    @SerialName("limit_credits") val limitCredits: Double? = null,
    /** The most it may spend in a day (UTC). Null: no daily limit. */
    @SerialName("daily_limit_credits") val dailyLimitCredits: Double? = null,
    /** What it has made this month counts for this much. */
    @SerialName("spent_credits") val spentCredits: Double,
    /** What it has made today counts for this much. */
    @SerialName("spent_today_credits") val spentTodayCredits: Double,
)

@Serializable
data class Conversation(
    @SerialName("id") val id: String,
    @SerialName("title") val title: String,
    @SerialName("updated_at") val updatedAt: String,
    @SerialName("messages") val messages: List<Message>,
)

@Serializable(with = Message.Serializer::class)
sealed interface Message {
    data class User(val value: UserMessage) : Message
    data class Agent(val value: AgentMessage) : Message

    object Serializer : KSerializer<Message> {
        override val descriptor: SerialDescriptor = buildClassSerialDescriptor("Message")

        override fun deserialize(decoder: Decoder): Message {
            val input = decoder as? JsonDecoder ?: throw SerializationException("Message is read from JSON only")
            val element = input.decodeJsonElement()
            return when (val kind = element.jsonObject["role"]?.jsonPrimitive?.content) {
                "user" -> User(input.json.decodeFromJsonElement(UserMessage.serializer(), element))
                "agent" -> Agent(input.json.decodeFromJsonElement(AgentMessage.serializer(), element))
                else -> throw SerializationException("Unknown Message role: $kind")
            }
        }

        override fun serialize(encoder: Encoder, value: Message) = when (value) {
            is User -> encoder.encodeSerializableValue(UserMessage.serializer(), value.value)
            is Agent -> encoder.encodeSerializableValue(AgentMessage.serializer(), value.value)
        }
    }
}

@Serializable
data class UserMessage(
    @SerialName("id") val id: String,
    @SerialName("role") val role: String,
    @SerialName("text") val text: String,
    /** What was attached. Absent when nothing was, and in messages kept before it was. */
    @SerialName("attachments") val attachments: List<AttachedMedia>? = null,
    /** The character the message asked to put on screen, if any. */
    @SerialName("cast") val cast: CharacterCast? = null,
    /** The language model the user picked to run the agent; `null` was Auto. */
    @SerialName("agent_model") val agentModel: String? = null,
    @SerialName("created_at") val createdAt: String,
)

@Serializable(with = AttachedMediaAspect.Serializer::class)
enum class AttachedMediaAspect(val value: String) {
    V16x9("16:9"),
    V9x16("9:16"),
    V1x1("1:1"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<AttachedMediaAspect> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("AttachedMediaAspect", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): AttachedMediaAspect = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: AttachedMediaAspect) = encoder.encodeString(value.value)
    }
}

/** A picture or a video that went with a message, as the conversation shows it. */
@Serializable
data class AttachedMedia(
    /** Its library id. */
    @SerialName("id") val id: String,
    @SerialName("kind") val kind: MediaKind,
    @SerialName("title") val title: String,
    @SerialName("aspect") val aspect: AttachedMediaAspect,
    @SerialName("image") val image: String? = null,
    @SerialName("video") val video: String? = null,
    @SerialName("artwork") val artwork: MockArtwork,
)

@Serializable(with = MediaKind.Serializer::class)
enum class MediaKind(val value: String) {
    Video("video"),
    Image("image"),
    Audio("audio"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<MediaKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("MediaKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): MediaKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: MediaKind) = encoder.encodeString(value.value)
    }
}

/** Who a request puts on screen: just enough of a character to show and to start a shot from. */
@Serializable
data class CharacterCast(
    @SerialName("slug") val slug: String,
    @SerialName("name") val name: String,
    /** A portrait, when there is one. Without one, `artwork` stands in with the name's initial. */
    @SerialName("image") val image: String? = null,
)

@Serializable(with = AgentMessageState.Serializer::class)
enum class AgentMessageState(val value: String) {
    Working("working"),
    Done("done"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<AgentMessageState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("AgentMessageState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): AgentMessageState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: AgentMessageState) = encoder.encodeString(value.value)
    }
}

@Serializable
data class AgentMessage(
    @SerialName("id") val id: String,
    @SerialName("role") val role: String,
    @SerialName("state") val state: AgentMessageState,
    @SerialName("steps") val steps: List<AgentStep>,
    /** The reply, once the agent has finished. */
    @SerialName("text") val text: String? = null,
    /** Generations produced in this turn; each can be opened in the studio. */
    @SerialName("generation_ids") val generationIds: List<String>,
    /** Set when the turn analysed a video. */
    @SerialName("analysis") val analysis: VideoAnalysis? = null,
    /** What the console's chat read for its answer. Never on a Studio reply. */
    @SerialName("found") val found: Found? = null,
    /** Something priced and waiting for a yes, in the console's chat. */
    @SerialName("offer") val offer: Offer? = null,
    /** A change to the instance, in the console's chat. It is made only when the person presses for it. */
    @SerialName("change") val change: ChangeOffer? = null,
    @SerialName("elapsed_ms") val elapsedMs: Double,
    @SerialName("created_at") val createdAt: String,
)

@Serializable(with = AgentStepKind.Serializer::class)
enum class AgentStepKind(val value: String) {
    Plan("plan"),
    Tool("tool"),
    Review("review"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<AgentStepKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("AgentStepKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): AgentStepKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: AgentStepKind) = encoder.encodeString(value.value)
    }
}

/** One thing the agent did: a decision, a tool call against a capability, or a review of its own output. */
@Serializable
data class AgentStep(
    @SerialName("id") val id: String,
    @SerialName("kind") val kind: AgentStepKind,
    @SerialName("title") val title: String,
    @SerialName("detail") val detail: String,
    /** The capability called, for tool and review steps. */
    @SerialName("app") val app: String? = null,
    @SerialName("state") val state: AgentStepState,
)

@Serializable(with = AgentStepState.Serializer::class)
enum class AgentStepState(val value: String) {
    Pending("pending"),
    Running("running"),
    Done("done"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<AgentStepState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("AgentStepState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): AgentStepState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: AgentStepState) = encoder.encodeString(value.value)
    }
}

@Serializable
data class VideoAnalysis(
    @SerialName("summary") val summary: String,
    @SerialName("moments") val moments: List<VideoMoment>,
    @SerialName("tags") val tags: List<String>,
)

/** A moment an understanding capability found in a video. */
@Serializable
data class VideoMoment(
    @SerialName("at_seconds") val atSeconds: Double,
    @SerialName("label") val label: String,
)

/** Where the rest of it is in the console, and what the way there is called. */
@Serializable
data class FoundMore(
    @SerialName("label") val label: String,
    @SerialName("href") val href: String,
)

@Serializable
data class Found(
    @SerialName("rows") val rows: List<FoundRow>,
    /** Where the rest of it is in the console, and what the way there is called. */
    @SerialName("more") val more: FoundMore? = null,
    /** The jobs the answer is about, by id. */
    @SerialName("jobs") val jobs: List<String>,
    /** Where a newer version is started from, when the question was about that. */
    @SerialName("update") val update: UpdateOffer? = null,
)

/** A line of what the console's chat found: a job, a person or a model, with its figure. */
@Serializable
data class FoundRow(
    @SerialName("label") val label: String,
    @SerialName("note") val note: String? = null,
    @SerialName("value") val value: String,
    /** The model it is about, for its mark. */
    @SerialName("app") val app: String? = null,
    /** The job it is, by id, where it is one. */
    @SerialName("job") val job: String? = null,
    /** What pressing it says, where it is one of the things a question is about. */
    @SerialName("says") val says: String? = null,
    /** What a program wrote, behind a press, where it is something that went wrong. */
    @SerialName("lines") val lines: List<FoundLine>? = null,
)

/** A line of a program's log, with what is private taken out. */
@Serializable
data class FoundLine(
    @SerialName("at") val at: String,
    @SerialName("text") val text: String,
)

/** A newer version of a part of the instance. */
@Serializable
data class UpdateOffer(
    @SerialName("title") val title: String,
    @SerialName("effect") val effect: String,
    /** Where it is started, on GitHub. */
    @SerialName("href") val href: String? = null,
    /** What to paste on the server, where it is started there. */
    @SerialName("command") val command: String? = null,
    /** The version the button here installs, where the server has the helper that does it. */
    @SerialName("version") val version: String? = null,
)

@Serializable(with = OfferKind.Serializer::class)
enum class OfferKind(val value: String) {
    Image("image"),
    Video("video"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<OfferKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("OfferKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): OfferKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: OfferKind) = encoder.encodeString(value.value)
    }
}

/** What a picture or a video would be, and its price in words. */
@Serializable
data class Offer(
    @SerialName("kind") val kind: OfferKind,
    @SerialName("prompt") val prompt: String,
    @SerialName("spec") val spec: String,
    @SerialName("price") val price: String,
)

@Serializable(with = ChangeOfferState.Serializer::class)
enum class ChangeOfferState(val value: String) {
    Waiting("waiting"),
    Made("made"),
    Declined("declined"),
    Sent("sent"),
    Gone("gone"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ChangeOfferState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ChangeOfferState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ChangeOfferState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ChangeOfferState) = encoder.encodeString(value.value)
    }
}

/** What the team answered one that was sent. Null until they do. */
@Serializable(with = ChangeOfferAnswer.Serializer::class)
enum class ChangeOfferAnswer(val value: String) {
    Approved("approved"),
    Declined("declined"),
    Expired("expired"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ChangeOfferAnswer> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ChangeOfferAnswer", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ChangeOfferAnswer = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ChangeOfferAnswer) = encoder.encodeString(value.value)
    }
}

/** A change to the instance that the console's chat offers. What it is made to was found by the host and not by the model. Sent: it was put to the team by someone whose role doesn't allow it. */
@Serializable
data class ChangeOffer(
    @SerialName("change") val change: AgentProposalChange,
    /** A model's name on the network, an account's id, a job's, or one of the instance's programs. */
    @SerialName("target") val target: String,
    @SerialName("amount") val amount: Double? = null,
    /** "switch off Text to video". */
    @SerialName("asks") val asks: String,
    /** "switched off Text to video". */
    @SerialName("did") val did: String,
    /** What it means for people, in a sentence or two. */
    @SerialName("effect") val effect: String,
    @SerialName("state") val state: ChangeOfferState,
    /** What the team answered one that was sent. Null until they do. */
    @SerialName("answer") val answer: ChangeOfferAnswer? = null,
)

/** A change that can be proposed: by an agent on the team, or in the console's chat. An agent proposes none that restarts something. */
@Serializable(with = AgentProposalChange.Serializer::class)
enum class AgentProposalChange(val value: String) {
    SwitchModelOff("switch_model_off"),
    SwitchModelOn("switch_model_on"),
    SetMarkup("set_markup"),
    SuspendAccount("suspend_account"),
    ResumeAccount("resume_account"),
    AddCredit("add_credit"),
    CancelJob("cancel_job"),
    RestartProgram("restart_program"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<AgentProposalChange> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("AgentProposalChange", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): AgentProposalChange = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: AgentProposalChange) = encoder.encodeString(value.value)
    }
}

@Serializable
data class ConversationSummary(
    @SerialName("id") val id: String,
    @SerialName("title") val title: String,
    @SerialName("updated_at") val updatedAt: String,
)

@Serializable
data class CostSummaryByClass(
    @SerialName("delivered") val delivered: Fees,
    @SerialName("failed_after_payment") val failedAfterPayment: Fees,
    @SerialName("uncertain") val uncertain: Fees,
    @SerialName("pending") val pending: Fees,
)

@Serializable
data class CostSummaryByApp(
    @SerialName("delivered") val delivered: Fees? = null,
    @SerialName("failed_after_payment") val failedAfterPayment: Fees? = null,
    @SerialName("uncertain") val uncertain: Fees? = null,
    @SerialName("pending") val pending: Fees? = null,
)

/** `GET /v1/costs/summary`. */
@Serializable
data class CostSummary(
    @SerialName("start") val start: String,
    @SerialName("end") val end: String,
    @SerialName("by_class") val byClass: CostSummaryByClass,
    @SerialName("jobs_with_cost") val jobsWithCost: Double,
    @SerialName("jobs_pending") val jobsPending: Double,
    @SerialName("by_app") val byApp: Map<String, CostSummaryByApp>,
)

@Serializable
data class Fees(
    @SerialName("fee_eth") val feeEth: String,
    @SerialName("fee_usd") val feeUsd: String? = null,
    @SerialName("row_count") val rowCount: Double,
)

/** `suspended`: held while its person's account is suspended. It works again when they are resumed. `expired`: its end date has passed. It works again if it is given a later one. */
@Serializable(with = CreatedApiKeyStatus.Serializer::class)
enum class CreatedApiKeyStatus(val value: String) {
    Active("active"),
    Revoked("revoked"),
    Suspended("suspended"),
    Expired("expired"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<CreatedApiKeyStatus> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("CreatedApiKeyStatus", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): CreatedApiKeyStatus = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: CreatedApiKeyStatus) = encoder.encodeString(value.value)
    }
}

/** Who revoked it: the person whose key it is, or an operator of the instance. Null while it isn't revoked. */
@Serializable(with = CreatedApiKeyRevokedBy.Serializer::class)
enum class CreatedApiKeyRevokedBy(val value: String) {
    Owner("owner"),
    Operator("operator"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<CreatedApiKeyRevokedBy> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("CreatedApiKeyRevokedBy", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): CreatedApiKeyRevokedBy = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: CreatedApiKeyRevokedBy) = encoder.encodeString(value.value)
    }
}

@Serializable
data class CreatedApiKey(
    @SerialName("id") val id: String,
    @SerialName("label") val label: String,
    /** First characters only; the full key is shown once, when created. */
    @SerialName("prefix") val prefix: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("last_used_at") val lastUsedAt: String? = null,
    /** `suspended`: held while its person's account is suspended. It works again when they are resumed. `expired`: its end date has passed. It works again if it is given a later one. */
    @SerialName("status") val status: CreatedApiKeyStatus,
    /** Who revoked it: the person whose key it is, or an operator of the instance. Null while it isn't revoked. */
    @SerialName("revoked_by") val revokedBy: CreatedApiKeyRevokedBy? = null,
    /** In a workspace, the name of the member who made the key. Null for a personal key. */
    @SerialName("created_by") val createdBy: String? = null,
    /** What it may spend and has. Null for a shared key, which has a budget of its own. */
    @SerialName("spending") val spending: ApiKeySpending? = null,
    /** When it stops working by itself. Null: it doesn't. */
    @SerialName("expires_at") val expiresAt: String? = null,
    /** The only models it may run, each by its name before any size (`modelOf`). Null: every model on offer. */
    @SerialName("models") val models: List<String>? = null,
    /** It was replaced, and the key before it still works until then. Null once that has stopped. */
    @SerialName("replaced_until") val replacedUntil: String? = null,
    /** The latest it can end, by what the owners of the instance hold everyone's keys to. Null: whenever its person likes. */
    @SerialName("ends_by") val endsBy: String? = null,
    /** What it was first used for. Null until it is used, and for a key that was first used more than a day after it was made. */
    @SerialName("first_call") val firstCall: FirstCall? = null,
    /** The full key. Returned once. */
    @SerialName("secret") val secret: String,
)

/** A user's balance in credits: their allocation's available amount after the instance's markup rule. */
@Serializable
data class CreditBalance(
    @SerialName("credits") val credits: Double,
    /** Set for a member of a workspace, who isn't told what is left: every amount here is then zero and means nothing. */
    @SerialName("withheld") val withheld: Boolean? = null,
    @SerialName("allowance") val allowance: BudgetSummary,
)

/** A user's budget in the provider's currency: what was granted, spent and is left. */
@Serializable
data class BudgetSummary(
    @SerialName("granted") val granted: String,
    @SerialName("spent") val spent: String,
    @SerialName("available") val available: String,
    @SerialName("currency") val currency: String,
)

@Serializable(with = CreditPurchaseState.Serializer::class)
enum class CreditPurchaseState(val value: String) {
    Unpaid("unpaid"),
    Expired("expired"),
    Adding("adding"),
    Added("added"),
    NeedsPerson("needs_person"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<CreditPurchaseState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("CreditPurchaseState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): CreditPurchaseState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: CreditPurchaseState) = encoder.encodeString(value.value)
    }
}

/** A purchase of credits by card. `adding` is paid and on its way. `needs_person` is paid, and whoever runs the instance has to look at it. */
@Serializable
data class CreditPurchase(
    @SerialName("id") val id: String,
    @SerialName("state") val state: CreditPurchaseState,
    @SerialName("amount") val amount: Money,
    @SerialName("credits") val credits: Double,
)

/** The payment and identity provider behind the engine, in the engine's terms: grants fund allocations, an allocation is a user's budget, usage is what was spent, a plan is the provider's plan. Nothing here is a second ledger: every amount is read from the provider. */
@Serializable
data class Money(
    /** Decimal string, as the engine and providers report amounts. */
    @SerialName("amount") val amount: String,
    @SerialName("currency") val currency: String,
)

@Serializable
data class CustomerCosts(
    /** Most spent first. */
    @SerialName("customers") val customers: List<CustomerCost>,
    /** The first job there is a record of. Null with none. Anything run before it was never counted. */
    @SerialName("since") val since: String? = null,
)

/** What one customer of one shared key cost over a time. */
@Serializable
data class CustomerCost(
    @SerialName("account_id") val accountId: String,
    @SerialName("customer") val customer: String? = null,
    /** Jobs that were paid for. */
    @SerialName("jobs") val jobs: Double,
    @SerialName("cost_usd") val costUsd: Double,
    @SerialName("failed_usd") val failedUsd: Double,
    /** Jobs whose cost isn't final, which are in none of the others. */
    @SerialName("pending") val pending: Double,
)

/** The answer to a delete. */
@Serializable
data class Deleted(
    @SerialName("deleted") val deleted: Boolean,
)

@Serializable(with = DeviceSessionPlatform.Serializer::class)
enum class DeviceSessionPlatform(val value: String) {
    Ios("ios"),
    Android("android"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<DeviceSessionPlatform> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("DeviceSessionPlatform", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): DeviceSessionPlatform = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: DeviceSessionPlatform) = encoder.encodeString(value.value)
    }
}

/** A phone or tablet signed in to the instance with its own revocable session. */
@Serializable
data class DeviceSession(
    @SerialName("id") val id: String,
    /** The device's own name, as it reported it ("Adam's iPhone"). */
    @SerialName("name") val name: String,
    @SerialName("platform") val platform: DeviceSessionPlatform,
    @SerialName("created_at") val createdAt: String,
    @SerialName("last_used_at") val lastUsedAt: String,
    /** The session making this request. */
    @SerialName("current") val current: Boolean,
)

/** A new device session. The token is shown once; the instance keeps only a keyed hash of it. */
@Serializable
data class DeviceToken(
    @SerialName("token") val token: String,
    @SerialName("device") val device: DeviceSession,
)

/** The answer to a change that has nothing else to say. */
@Serializable
data class Done(
    @SerialName("ok") val ok: Boolean,
)

/** Vectors for some texts, in the order the texts were given. */
@Serializable
data class Embeddings(
    /** The model that made them, which a device keeps beside each vector. Null when nothing can make one right now. */
    @SerialName("model") val model: String? = null,
    /** How long each vector is. 0 when there are none. */
    @SerialName("dimensions") val dimensions: Double,
    /** Each vector scaled to unit length, one signed byte a number, in base64. Empty when `model` is null. */
    @SerialName("vectors") val vectors: List<String>,
)

/** `GET /readyz`. */
@Serializable
data class EngineHealth(
    @SerialName("ready") val ready: Boolean,
    @SerialName("discovery_fresh") val discoveryFresh: Boolean,
    @SerialName("discovery_observed_at") val discoveryObservedAt: String? = null,
    @SerialName("discovery_error") val discoveryError: String? = null,
    @SerialName("cost_sync_at") val costSyncAt: String? = null,
    @SerialName("cost_sync_error") val costSyncError: String? = null,
    @SerialName("running_jobs") val runningJobs: Double,
    /** Async jobs waiting for a runner, and how long the oldest has waited. */
    @SerialName("queued_jobs") val queuedJobs: Double,
    @SerialName("oldest_queued_s") val oldestQueuedS: Double? = null,
    /** Cost rows the last sync could not place. */
    @SerialName("cost_sync_set_aside") val costSyncSetAside: Double? = null,
    /** Ended jobs whose cost stayed pending past the engine's patience, and how long ago the oldest ended. */
    @SerialName("costs_pending_too_long") val costsPendingTooLong: Double? = null,
    @SerialName("oldest_pending_cost_s") val oldestPendingCostS: Double? = null,
    /** Payments signed since this process started that named no payment session, so their cost is uncertain. */
    @SerialName("payments_without_id") val paymentsWithoutId: Double,
    /** Which half of the engine this deployment serves: `both`, `work` or `clearinghouse`. */
    @SerialName("role") val role: String,
    @SerialName("version") val version: String,
)

/** `session`: a paid hold on a runner that was asked through the engine while it was open. */
@Serializable(with = EngineJobMode.Serializer::class)
enum class EngineJobMode(val value: String) {
    Immediate("immediate"),
    Async("async"),
    Session("session"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<EngineJobMode> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("EngineJobMode", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): EngineJobMode = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: EngineJobMode) = encoder.encodeString(value.value)
    }
}

/** What the failure is about, where the job has failed. Null for one that has not. */
@Serializable(with = EngineJobCategory.Serializer::class)
enum class EngineJobCategory(val value: String) {
    Validation("validation"),
    Access("access"),
    Capacity("capacity"),
    Execution("execution"),
    Payment("payment"),
    Reporting("reporting"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<EngineJobCategory> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("EngineJobCategory", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): EngineJobCategory = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: EngineJobCategory) = encoder.encodeString(value.value)
    }
}

/** What is safe next, where the engine has one. `resume` for a queued job; null for one running or succeeded. */
@Serializable(with = EngineJobRecovery.Serializer::class)
enum class EngineJobRecovery(val value: String) {
    Retry("retry"),
    Resume("resume"),
    Check("check"),
    FixRequest("fix_request"),
    Admin("admin"),
    Final("final"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<EngineJobRecovery> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("EngineJobRecovery", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): EngineJobRecovery = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: EngineJobRecovery) = encoder.encodeString(value.value)
    }
}

/** `GET /v1/jobs` item. */
@Serializable
data class EngineJob(
    @SerialName("id") val id: String,
    @SerialName("actor_id") val actorId: String,
    @SerialName("tenant_id") val tenantId: String,
    @SerialName("operation_ref") val operationRef: String? = null,
    /** `session`: a paid hold on a runner that was asked through the engine while it was open. */
    @SerialName("mode") val mode: EngineJobMode,
    @SerialName("app") val app: String,
    @SerialName("capability") val capability: String? = null,
    @SerialName("model") val model: String? = null,
    @SerialName("state") val state: JobState,
    /** What the failure is about, where the job has failed. Null for one that has not. */
    @SerialName("category") val category: EngineJobCategory? = null,
    /** What is safe next, where the engine has one. `resume` for a queued job; null for one running or succeeded. */
    @SerialName("recovery") val recovery: EngineJobRecovery? = null,
    @SerialName("attempts") val attempts: List<JobAttempt>,
    @SerialName("failure") val failure: JobFailure? = null,
    @SerialName("result") val result: JobResultHold? = null,
    @SerialName("created_at") val createdAt: String,
    /** When a worker took an async job. Null while it waits, and for an immediate job, which starts when it is created. */
    @SerialName("started_at") val startedAt: String? = null,
    @SerialName("completed_at") val completedAt: String? = null,
)

@Serializable(with = JobState.Serializer::class)
enum class JobState(val value: String) {
    Queued("queued"),
    Running("running"),
    Succeeded("succeeded"),
    Failed("failed"),
    Uncertain("uncertain"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<JobState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("JobState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): JobState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: JobState) = encoder.encodeString(value.value)
    }
}

@Serializable
data class JobAttemptTimings(
    @SerialName("challenge_ms") val challengeMs: Double? = null,
    @SerialName("signing_ms") val signingMs: Double? = null,
    @SerialName("response_ms") val responseMs: Double? = null,
)

@Serializable
data class JobAttempt(
    @SerialName("job_id") val jobId: String,
    @SerialName("number") val number: Double,
    @SerialName("runner_url") val runnerUrl: String? = null,
    @SerialName("orchestrator_url") val orchestratorUrl: String? = null,
    @SerialName("allocation_id") val allocationId: String? = null,
    @SerialName("payment_sent") val paymentSent: Boolean,
    @SerialName("outcome") val outcome: String,
    @SerialName("status_code") val statusCode: Double? = null,
    @SerialName("started_at") val startedAt: String,
    @SerialName("ended_at") val endedAt: String? = null,
    @SerialName("timings") val timings: JobAttemptTimings? = null,
)

@Serializable
data class JobFailure(
    @SerialName("kind") val kind: String,
    @SerialName("message") val message: String,
    @SerialName("status_code") val statusCode: Double? = null,
    @SerialName("body") val body: String? = null,
    @SerialName("payment_sent") val paymentSent: Boolean,
    @SerialName("reason") val reason: String? = null,
)

@Serializable(with = JobResultHoldStorage.Serializer::class)
enum class JobResultHoldStorage(val value: String) {
    Inline("inline"),
    Stored("stored"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<JobResultHoldStorage> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("JobResultHoldStorage", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): JobResultHoldStorage = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: JobResultHoldStorage) = encoder.encodeString(value.value)
    }
}

/** Where the engine has an async job's answer. Only what says whether it is still held is read: what the answer was, how large and where it is served are its owner's. */
@Serializable
data class JobResultHold(
    @SerialName("storage") val storage: JobResultHoldStorage,
    /** When the engine drops it. Null for an answer that was never stored, or one kept as long as its job. */
    @SerialName("expires_at") val expiresAt: String? = null,
)

/** An async generation job, as the instance follows it (docs/generation.md). */
@Serializable
data class Generation(
    @SerialName("id") val id: String,
    @SerialName("state") val state: GenerationState,
    /** How far along it is, from 0 to 1, when whoever runs it says. The engine doesn't, so this is null. */
    @SerialName("progress") val progress: Double? = null,
    /** How long a job like this usually takes once it starts, in seconds, when that is known. */
    @SerialName("typical_seconds") val typicalSeconds: Double? = null,
    /** Exactly what was asked for. */
    @SerialName("request") val request: GenerationRequest,
    /** The request's inputs, each with its title and still. Empty for a job made from words alone. */
    @SerialName("inputs") val inputs: List<GenerationInput>,
    /** What it costs: the quote while it is in flight, and what was really charged once `credits_final`. */
    @SerialName("credits_charged") val creditsCharged: Double,
    @SerialName("credits_final") val creditsFinal: Boolean,
    /** Set when the state is `failed`. A cancelled job is a failed one whose code is `cancelled`. */
    @SerialName("failure") val failure: GenerationFailure? = null,
    /** The library item it became, once it has succeeded and been kept. */
    @SerialName("media_id") val mediaId: String? = null,
    /** The instance's own address for the picture it became. Null for a video, and until there is one. */
    @SerialName("image") val image: String? = null,
    /** The instance's own address for the video it became, to play or download. Null for a picture, and until there is one. */
    @SerialName("video") val video: String? = null,
    @SerialName("created_at") val createdAt: String,
    @SerialName("artwork") val artwork: MockArtwork,
)

@Serializable(with = GenerationState.Serializer::class)
enum class GenerationState(val value: String) {
    Queued("queued"),
    Running("running"),
    Succeeded("succeeded"),
    Failed("failed"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<GenerationState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("GenerationState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): GenerationState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: GenerationState) = encoder.encodeString(value.value)
    }
}

@Serializable(with = GenerationRequestAspect.Serializer::class)
enum class GenerationRequestAspect(val value: String) {
    V16x9("16:9"),
    V9x16("9:16"),
    V1x1("1:1"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<GenerationRequestAspect> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("GenerationRequestAspect", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): GenerationRequestAspect = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: GenerationRequestAspect) = encoder.encodeString(value.value)
    }
}

@Serializable
data class GenerationRequest(
    @SerialName("kind") val kind: MediaKind,
    @SerialName("app") val app: String,
    @SerialName("prompt") val prompt: String,
    @SerialName("aspect") val aspect: GenerationRequestAspect,
    /** Video and audio only. */
    @SerialName("duration_seconds") val durationSeconds: Double? = null,
    /** Video only. */
    @SerialName("resolution") val resolution: VideoResolution? = null,
    @SerialName("negative_prompt") val negativePrompt: String? = null,
    /** Image-to-video only: the image the shot starts from, such as a character's portrait. */
    @SerialName("first_frame") val firstFrame: String? = null,
    /** Image-to-video only: the image the shot ends on. */
    @SerialName("last_frame") val lastFrame: String? = null,
    /** Images the result should follow: a subject, a place, a style. */
    @SerialName("references") val references: List<String>? = null,
    /** The video or picture to change. Video-to-video and image-edit can't run without one. */
    @SerialName("source") val source: String? = null,
    /** From a shared key only: the app's own id for whichever of its customers this is for. */
    @SerialName("customer") val customer: String? = null,
)

@Serializable(with = VideoResolution.Serializer::class)
enum class VideoResolution(val value: String) {
    V480p("480p"),
    V540p("540p"),
    V720p("720p"),
    V1080p("1080p"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<VideoResolution> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("VideoResolution", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): VideoResolution = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: VideoResolution) = encoder.encodeString(value.value)
    }
}

@Serializable(with = GenerationInputKind.Serializer::class)
enum class GenerationInputKind(val value: String) {
    Image("image"),
    Video("video"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<GenerationInputKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("GenerationInputKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): GenerationInputKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: GenerationInputKind) = encoder.encodeString(value.value)
    }
}

/** One input a generation was made from, described for a tile when the job was made. */
@Serializable
data class GenerationInput(
    @SerialName("role") val role: GenerationInputRole,
    /** The library item, or null for an input given as an address. */
    @SerialName("media_id") val mediaId: String? = null,
    @SerialName("kind") val kind: GenerationInputKind,
    @SerialName("title") val title: String,
    /** A still of it, when there is one. */
    @SerialName("image") val image: String? = null,
)

@Serializable(with = GenerationInputRole.Serializer::class)
enum class GenerationInputRole(val value: String) {
    FirstFrame("first_frame"),
    LastFrame("last_frame"),
    Reference("reference"),
    Source("source"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<GenerationInputRole> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("GenerationInputRole", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): GenerationInputRole = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: GenerationInputRole) = encoder.encodeString(value.value)
    }
}

@Serializable
data class GenerationFailure(
    @SerialName("code") val code: GenerationFailureCode,
    /** One sentence for the person, saying what happened and whether it cost anything. */
    @SerialName("message") val message: String,
)

/** Why a generation didn't finish, in words a tile can branch on. `cancelled` is the person's own doing and cost nothing; `outcome_unknown` is a job that may have been paid for and whose end nobody saw. */
@Serializable(with = GenerationFailureCode.Serializer::class)
enum class GenerationFailureCode(val value: String) {
    Cancelled("cancelled"),
    NoCapacity("no_capacity"),
    NotAvailable("not_available"),
    InsufficientCredits("insufficient_credits"),
    AccountPaused("account_paused"),
    Failed("failed"),
    ResultTooLarge("result_too_large"),
    ResultLost("result_lost"),
    OutcomeUnknown("outcome_unknown"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<GenerationFailureCode> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("GenerationFailureCode", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): GenerationFailureCode = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: GenerationFailureCode) = encoder.encodeString(value.value)
    }
}

@Serializable
data class Grant(
    @SerialName("id") val id: String,
    @SerialName("label") val label: String,
    @SerialName("funded") val funded: Money,
    @SerialName("allocated") val allocated: Money,
    @SerialName("spent") val spent: Money,
    /** When it was made, where the provider says. */
    @SerialName("created_at") val createdAt: String? = null,
)

/** How someone can sign in. `readable` is false when this instance can't ask its identity provider, and nothing is then listed. */
@Serializable
data class HeldSignInMethods(
    @SerialName("readable") val readable: Boolean,
    @SerialName("methods") val methods: List<HeldSignInMethod>,
)

@Serializable(with = HeldSignInMethodKind.Serializer::class)
enum class HeldSignInMethodKind(val value: String) {
    Passkey("passkey"),
    Password("password"),
    Provider("provider"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<HeldSignInMethodKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("HeldSignInMethodKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): HeldSignInMethodKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: HeldSignInMethodKind) = encoder.encodeString(value.value)
    }
}

/** A way someone can sign in to their account, as the identity provider keeps it. */
@Serializable
data class HeldSignInMethod(
    @SerialName("kind") val kind: HeldSignInMethodKind,
    /** The provider's own id for it. Null for an account elsewhere, such as Google's, which has none. */
    @SerialName("id") val id: String? = null,
    /** The passkey's name, or the account elsewhere it is ("ada@example.com"). Null when it has none. */
    @SerialName("name") val name: String? = null,
    /** Whose account it is, for `provider`: "google". Null otherwise. */
    @SerialName("provider") val provider: String? = null,
    /** When it was added, or for a password when it was last set. Null when the provider doesn't say. */
    @SerialName("added_at") val addedAt: String? = null,
)

@Serializable
data class InstanceDescriptionLogo(
    /** A square mark, or null to set the name's first letter in type. */
    @SerialName("symbol") val symbol: String? = null,
    /** The full logo, or null to set the name in type. */
    @SerialName("wordmark") val wordmark: String? = null,
    /** Draw the marks in the text colour, using only their shape. */
    @SerialName("tint") val tint: Boolean,
)

/** Overrides for colour tokens, per theme, keyed by token name ("primary"). Tokens not listed keep their default. */
@Serializable
data class InstanceDescriptionTheme(
    @SerialName("dark") val dark: Map<String, String>,
    @SerialName("light") val light: Map<String, String>,
)

@Serializable
data class InstanceDescriptionSurfaces(
    @SerialName("app") val app: Boolean,
    @SerialName("console") val console: Boolean,
    @SerialName("api") val api: Boolean,
    @SerialName("mcp") val mcp: Boolean,
    @SerialName("mobile") val mobile: Boolean,
    @SerialName("mobile_console") val mobileConsole: Boolean,
)

/** Who pays for what runs here: `owner` is whoever runs the instance, and `merchant` is the people who use it. Absent from an instance of an earlier version. */
@Serializable(with = InstanceDescriptionPaymentsMode.Serializer::class)
enum class InstanceDescriptionPaymentsMode(val value: String) {
    Owner("owner"),
    Merchant("merchant"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<InstanceDescriptionPaymentsMode> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("InstanceDescriptionPaymentsMode", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): InstanceDescriptionPaymentsMode = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: InstanceDescriptionPaymentsMode) = encoder.encodeString(value.value)
    }
}

@Serializable
data class InstanceDescriptionMobileIos(
    @SerialName("bundle_id") val bundleId: String,
    @SerialName("minimum_version") val minimumVersion: String? = null,
)

@Serializable
data class InstanceDescriptionMobileAndroid(
    @SerialName("application_id") val applicationId: String,
    @SerialName("minimum_version") val minimumVersion: String? = null,
    /** What the Android app starts Firebase Cloud Messaging with, to be given an address for alerts. None of it is secret: it ships in every Android app. Null when the instance has none. */
    @SerialName("firebase") val firebase: InstanceFirebase? = null,
)

/** The native apps built for this instance. Sign-in returns only to these; an app not listed can't sign in. */
@Serializable
data class InstanceDescriptionMobile(
    @SerialName("ios") val ios: InstanceDescriptionMobileIos? = null,
    @SerialName("android") val android: InstanceDescriptionMobileAndroid? = null,
)

@Serializable(with = InstanceDescriptionSignInSignUp.Serializer::class)
enum class InstanceDescriptionSignInSignUp(val value: String) {
    Open("open"),
    Invite("invite"),
    Closed("closed"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<InstanceDescriptionSignInSignUp> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("InstanceDescriptionSignInSignUp", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): InstanceDescriptionSignInSignUp = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: InstanceDescriptionSignInSignUp) = encoder.encodeString(value.value)
    }
}

@Serializable
data class InstanceDescriptionSignIn(
    @SerialName("methods") val methods: List<SignInMethodName>,
    @SerialName("sign_up") val signUp: InstanceDescriptionSignInSignUp,
)

@Serializable
data class InstanceDescriptionContent(
    @SerialName("characters") val characters: Boolean,
    @SerialName("adult_content") val adultContent: Boolean,
    /** How many characters a person may make. Absent where there is no limit. */
    @SerialName("character_limit") val characterLimit: Double? = null,
)

@Serializable
data class InstanceDescriptionHome(
    @SerialName("background_image") val backgroundImage: String? = null,
    @SerialName("background_poster") val backgroundPoster: String? = null,
    @SerialName("background_video") val backgroundVideo: String? = null,
    /** Draw a live aurora over the background image. */
    @SerialName("aurora") val aurora: Boolean,
)

/** What a client needs to know about an instance before anyone signs in: how it looks, what it serves and how to sign in. Read from the instance config, so there is no engine call behind it. URLs are absolute and theme colours are sRGB hex, so a client that can't read CSS can use them as they are. */
@Serializable
data class InstanceDescription(
    @SerialName("api_version") val apiVersion: String,
    @SerialName("name") val name: String,
    @SerialName("logo") val logo: InstanceDescriptionLogo,
    /** Overrides for colour tokens, per theme, keyed by token name ("primary"). Tokens not listed keep their default. */
    @SerialName("theme") val theme: InstanceDescriptionTheme,
    @SerialName("surfaces") val surfaces: InstanceDescriptionSurfaces,
    /** Who pays for what runs here: `owner` is whoever runs the instance, and `merchant` is the people who use it. Absent from an instance of an earlier version. */
    @SerialName("payments_mode") val paymentsMode: InstanceDescriptionPaymentsMode? = null,
    /** How many credits are a dollar. Every balance and price is held in credits; where `payments_mode` is `owner` they are shown in dollars at this rate. Absent from an instance of an earlier version. */
    @SerialName("credits_per_usd") val creditsPerUsd: Double? = null,
    /** The native apps built for this instance. Sign-in returns only to these; an app not listed can't sign in. */
    @SerialName("mobile") val mobile: InstanceDescriptionMobile,
    @SerialName("sign_in") val signIn: InstanceDescriptionSignIn,
    @SerialName("content") val content: InstanceDescriptionContent,
    /** Whether the instance has a name or marks of its own, rather than the ones the software comes with. */
    @SerialName("own_brand") val ownBrand: Boolean? = null,
    /** Whether everyone who signs in may open the console, rather than only the people who run the instance. */
    @SerialName("console_for_everyone") val consoleForEveryone: Boolean? = null,
    @SerialName("home") val home: InstanceDescriptionHome,
)

/** The public values of a Firebase project, as its settings page gives them for one Android app. */
@Serializable
data class InstanceFirebase(
    @SerialName("project_id") val projectId: String,
    @SerialName("app_id") val appId: String,
    @SerialName("api_key") val apiKey: String,
    @SerialName("sender_id") val senderId: String,
)

/** A way to sign in that an instance can offer. */
@Serializable(with = SignInMethodName.Serializer::class)
enum class SignInMethodName(val value: String) {
    Email("email"),
    Passkey("passkey"),
    Google("google"),
    Apple("apple"),
    Discord("discord"),
    Coinbase("coinbase"),
    Wallet("wallet"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<SignInMethodName> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("SignInMethodName", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): SignInMethodName = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: SignInMethodName) = encoder.encodeString(value.value)
    }
}

/** Someone who runs the instance, for the people who use it to ask. */
@Serializable
data class InstanceOwner(
    @SerialName("name") val name: String,
    @SerialName("email") val email: String? = null,
)

@Serializable(with = KnownActorAllocationStatus.Serializer::class)
enum class KnownActorAllocationStatus(val value: String) {
    Active("active"),
    Paused("paused"),
    Exhausted("exhausted"),
    Revoked("revoked"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<KnownActorAllocationStatus> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("KnownActorAllocationStatus", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): KnownActorAllocationStatus = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: KnownActorAllocationStatus) = encoder.encodeString(value.value)
    }
}

@Serializable
data class KnownActorAllocation(
    @SerialName("grant_id") val grantId: String,
    @SerialName("allocation_id") val allocationId: String,
    @SerialName("currency") val currency: String,
    @SerialName("status") val status: KnownActorAllocationStatus,
    @SerialName("created_at") val createdAt: String,
    @SerialName("updated_at") val updatedAt: String,
    @SerialName("label") val label: String,
)

/** `GET /v1/clearinghouse/actors` item: the tenant's allotted actors and the people an identity provider signed in. */
@Serializable
data class KnownActor(
    @SerialName("tenant_id") val tenantId: String,
    @SerialName("actor_id") val actorId: String,
    @SerialName("label") val label: String,
    @SerialName("name") val name: String? = null,
    @SerialName("allocation") val allocation: KnownActorAllocation? = null,
    @SerialName("first_seen_at") val firstSeenAt: String? = null,
    @SerialName("last_seen_at") val lastSeenAt: String? = null,
    /** Whether the actor has been given an allocation. */
    @SerialName("allotted") val allotted: Boolean,
)

@Serializable(with = LiveDestinationPlatform.Serializer::class)
enum class LiveDestinationPlatform(val value: String) {
    Youtube("youtube"),
    Twitch("twitch"),
    Custom("custom"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<LiveDestinationPlatform> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("LiveDestinationPlatform", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): LiveDestinationPlatform = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: LiveDestinationPlatform) = encoder.encodeString(value.value)
    }
}

@Serializable
data class LiveDestination(
    @SerialName("id") val id: String,
    @SerialName("platform") val platform: LiveDestinationPlatform,
    @SerialName("label") val label: String,
    /** RTMP ingest URL. */
    @SerialName("url") val url: String,
    /** Last four characters of the stream key; the key itself is never returned. */
    @SerialName("key_hint") val keyHint: String,
    @SerialName("enabled") val enabled: Boolean,
)

/** One reading of a live session's output stream. */
@Serializable
data class LiveHealth(
    @SerialName("at") val at: String,
    @SerialName("bitrate_kbps") val bitrateKbps: Double,
    @SerialName("fps") val fps: Double,
    @SerialName("dropped_frames") val droppedFrames: Double,
    /** Camera to restyled output. */
    @SerialName("latency_ms") val latencyMs: Double,
)

/** A saved restyle for Live mode: a named prompt to switch to while on air. */
@Serializable
data class LiveLook(
    @SerialName("id") val id: String,
    @SerialName("name") val name: String,
    @SerialName("prompt") val prompt: String,
    @SerialName("artwork") val artwork: MockArtwork,
)

@Serializable(with = LiveSessionState.Serializer::class)
enum class LiveSessionState(val value: String) {
    Live("live"),
    Ended("ended"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<LiveSessionState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("LiveSessionState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): LiveSessionState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: LiveSessionState) = encoder.encodeString(value.value)
    }
}

@Serializable
data class LiveSession(
    @SerialName("id") val id: String,
    @SerialName("app") val app: String,
    @SerialName("state") val state: LiveSessionState,
    @SerialName("prompt") val prompt: String,
    @SerialName("destination_ids") val destinationIds: List<String>,
    @SerialName("recording") val recording: Boolean,
    @SerialName("started_at") val startedAt: String,
    /** Set when the session ended and was recorded. */
    @SerialName("recording_media_id") val recordingMediaId: String? = null,
)

/** Whether the person runs this instance. An app offers the console from this; the server still decides every request. */
@Serializable(with = MeRole.Serializer::class)
enum class MeRole(val value: String) {
    User("user"),
    Operator("operator"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<MeRole> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("MeRole", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): MeRole = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: MeRole) = encoder.encodeString(value.value)
    }
}

@Serializable
data class Me(
    @SerialName("id") val id: String,
    @SerialName("name") val name: String,
    @SerialName("email") val email: String? = null,
    /** Whether the person runs this instance. An app offers the console from this; the server still decides every request. */
    @SerialName("role") val role: MeRole,
    /** What they may do on the team that runs this instance, as it is now. Null for anyone not on the team. */
    @SerialName("team_role") val teamRole: OperatorRole? = null,
    /** The balance of the account they are working in. */
    @SerialName("balance") val balance: CreditBalance,
    /** The account they are working in: their own, or a workspace. Everything they see and make is that account's. */
    @SerialName("account") val account: AccountSummary,
)

/** What an operator may do in the console. Whether the console opens at all is the session's `operator` role. */
@Serializable(with = OperatorRole.Serializer::class)
enum class OperatorRole(val value: String) {
    Owner("owner"),
    Member("member"),
    Viewer("viewer"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<OperatorRole> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("OperatorRole", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): OperatorRole = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: OperatorRole) = encoder.encodeString(value.value)
    }
}

@Serializable(with = MediaItemSource.Serializer::class)
enum class MediaItemSource(val value: String) {
    Generation("generation"),
    Upload("upload"),
    Recording("recording"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<MediaItemSource> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("MediaItemSource", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): MediaItemSource = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: MediaItemSource) = encoder.encodeString(value.value)
    }
}

@Serializable(with = MediaItemAspect.Serializer::class)
enum class MediaItemAspect(val value: String) {
    V16x9("16:9"),
    V9x16("9:16"),
    V1x1("1:1"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<MediaItemAspect> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("MediaItemAspect", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): MediaItemAspect = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: MediaItemAspect) = encoder.encodeString(value.value)
    }
}

/** Something in the user's library: an upload or a generation, with what the product understood about it. */
@Serializable
data class MediaItem(
    @SerialName("id") val id: String,
    @SerialName("kind") val kind: MediaKind,
    @SerialName("source") val source: MediaItemSource,
    @SerialName("title") val title: String,
    /** Automatic description, from a video understanding capability. */
    @SerialName("description") val description: String,
    @SerialName("tags") val tags: List<String>,
    @SerialName("app") val app: String? = null,
    @SerialName("prompt") val prompt: String? = null,
    @SerialName("aspect") val aspect: MediaItemAspect,
    @SerialName("duration_seconds") val durationSeconds: Double? = null,
    @SerialName("created_at") val createdAt: String,
    /** A still of the media, when there is one. Tiles without one show `artwork`. */
    @SerialName("image") val image: String? = null,
    /** The instance's own address for the file, when it is a video this instance keeps and can play. */
    @SerialName("video") val video: String? = null,
    @SerialName("artwork") val artwork: MockArtwork,
    /** In a workspace's library, the name of the member who made or added it. Null where there is no workspace. */
    @SerialName("made_by") val madeBy: String? = null,
    /** Whether the person asking made or added it. Only they can share it or delete it. Absent from an instance of an earlier version. */
    @SerialName("mine") val mine: Boolean? = null,
    /** Whether everyone in its workspace can see it. Until it is shared, only who made it can. Absent from an instance of an earlier version. */
    @SerialName("shared") val shared: Boolean? = null,
)

@Serializable(with = MemberUsageRowKind.Serializer::class)
enum class MemberUsageRowKind(val value: String) {
    Member("member"),
    FormerMember("former_member"),
    Key("key"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<MemberUsageRowKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("MemberUsageRowKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): MemberUsageRowKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: MemberUsageRowKind) = encoder.encodeString(value.value)
    }
}

/** One line of a workspace's usage by who caused it: a member, someone who has left, or an API key. */
@Serializable
data class MemberUsageRow(
    @SerialName("kind") val kind: MemberUsageRowKind,
    @SerialName("id") val id: String,
    /** The person's name, or the key's label. */
    @SerialName("name") val name: String,
    @SerialName("role") val role: WorkspaceRole? = null,
    @SerialName("credits") val credits: Double,
    @SerialName("jobs") val jobs: Double,
    @SerialName("last_used_at") val lastUsedAt: String? = null,
)

/** A memory as the instance writes it, for the device to keep: one plain sentence about the person. */
@Serializable
data class MemoryDraft(
    @SerialName("text") val text: String,
    /** 1 to 10, and 10 matters most. */
    @SerialName("importance") val importance: Double,
)

/** What a new account starts with, as the console's Grants page says it on a phone. Choosing it is done on the web. */
@Serializable
data class NewAccountsStart(
    /** The grant new accounts start from. Null when none is chosen, or the one chosen is no longer on the engine. */
    @SerialName("grant_id") val grantId: String? = null,
    /** One sentence in the console's words, such as "Each new person starts with $5.00 from Launch credits." */
    @SerialName("summary") val summary: String,
    /** False where the instance is on sample data, so nothing is given out yet. */
    @SerialName("live") val live: Boolean,
)

/** A capability on the network as the operator sees it: what it's called, whether this instance offers it, and who can run it now. */
@Serializable
data class OfferedCapability(
    @SerialName("app") val app: String,
    /** What it is, as the interface names it: "Text to video". */
    @SerialName("name") val name: String,
    /** Whether this instance offers it to its users. */
    @SerialName("enabled") val enabled: Boolean,
    /** Multiplier on wholesale cost; null uses the instance default. */
    @SerialName("markup") val markup: Double? = null,
    /** Compute operators' runners that advertise it, and how many are ready now. */
    @SerialName("runner_count") val runnerCount: Double,
    @SerialName("ready_count") val readyCount: Double,
    /** True when discovery hasn't seen it lately. */
    @SerialName("stale") val stale: Boolean,
)

/** Off, on, or on but Apple or Google has said the phone can no longer be reached. */
@Serializable(with = OperatorAlertsState.Serializer::class)
enum class OperatorAlertsState(val value: String) {
    Off("off"),
    On("on"),
    NotReaching("not_reaching"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<OperatorAlertsState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("OperatorAlertsState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): OperatorAlertsState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: OperatorAlertsState) = encoder.encodeString(value.value)
    }
}

/** Alerts on one operator's phone: whether the instance can send any, which are on, and until when. */
@Serializable
data class OperatorAlerts(
    /** Whether this instance can send to this phone's platform at all. */
    @SerialName("offered") val offered: Boolean,
    /** Off, on, or on but Apple or Google has said the phone can no longer be reached. */
    @SerialName("state") val state: OperatorAlertsState,
    @SerialName("kinds") val kinds: List<OperatorAlertChoice>,
    /** When alerts end unless the phone signs in again. Null while they are off. */
    @SerialName("until") val until: String? = null,
    @SerialName("last_alert_at") val lastAlertAt: String? = null,
)

/** One choice on a phone's Alerts page, with the words for its switch. */
@Serializable
data class OperatorAlertChoice(
    @SerialName("kind") val kind: OperatorAlertKind,
    /** "The engine stops being ready". */
    @SerialName("label") val label: String,
    @SerialName("on") val on: Boolean,
)

/** Something an operator's phone can choose to be told about. The names are the ones Status uses. */
@Serializable(with = OperatorAlertKind.Serializer::class)
enum class OperatorAlertKind(val value: String) {
    EngineNotReady("engine_not_ready"),
    JobsFailing("jobs_failing"),
    JobsWaiting("jobs_waiting"),
    FundsLow("funds_low"),
    ReportsWaiting("reports_waiting"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<OperatorAlertKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("OperatorAlertKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): OperatorAlertKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: OperatorAlertKind) = encoder.encodeString(value.value)
    }
}

/** A value for the phone's key to sign, once, before it expires. */
@Serializable
data class OperatorChallenge(
    @SerialName("nonce") val nonce: String,
    @SerialName("expires_at") val expiresAt: String,
)

/** A new operator device session. The token is shown once; the instance keeps only a keyed hash of it. */
@Serializable
data class OperatorDeviceToken(
    @SerialName("token") val token: String,
    @SerialName("device") val device: OperatorDeviceSession,
)

@Serializable(with = OperatorDeviceSessionPlatform.Serializer::class)
enum class OperatorDeviceSessionPlatform(val value: String) {
    Ios("ios"),
    Android("android"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<OperatorDeviceSessionPlatform> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("OperatorDeviceSessionPlatform", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): OperatorDeviceSessionPlatform = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: OperatorDeviceSessionPlatform) = encoder.encodeString(value.value)
    }
}

/** An operator's phone enrolled for the console: its own session, bound to a key in the phone's secure hardware. */
@Serializable
data class OperatorDeviceSession(
    @SerialName("id") val id: String,
    /** Whose phone it is. */
    @SerialName("user_id") val userId: String,
    @SerialName("user_name") val userName: String,
    /** The phone's own name, as it reported it. */
    @SerialName("name") val name: String,
    @SerialName("platform") val platform: OperatorDeviceSessionPlatform,
    @SerialName("created_at") val createdAt: String,
    @SerialName("last_used_at") val lastUsedAt: String,
    /** When the phone last proved a face or fingerprint to open the console. */
    @SerialName("last_unlocked_at") val lastUnlockedAt: String? = null,
    /** When the session ends whatever its use, and the operator signs in again. */
    @SerialName("expires_at") val expiresAt: String,
)

@Serializable
data class OperatorStatusOperator(
    @SerialName("name") val name: String,
    @SerialName("email") val email: String? = null,
    @SerialName("role_name") val roleName: String,
    @SerialName("role_can") val roleCan: String,
)

@Serializable
data class OperatorStatusToday(
    @SerialName("active_users") val activeUsers: Double,
    @SerialName("jobs") val jobs: Double,
    @SerialName("failed") val failed: Double,
    @SerialName("revenue_usd") val revenueUsd: Double,
    @SerialName("wholesale_usd") val wholesaleUsd: Double,
    @SerialName("margin_usd") val marginUsd: Double,
    @SerialName("revenue_estimated") val revenueEstimated: Boolean,
)

@Serializable
data class OperatorStatusService(
    @SerialName("engine_ready") val engineReady: Boolean,
    @SerialName("discovery_fresh") val discoveryFresh: Boolean,
    @SerialName("discovery_observed_at") val discoveryObservedAt: String? = null,
    @SerialName("cost_sync_at") val costSyncAt: String? = null,
    @SerialName("cost_sync_error") val costSyncError: String? = null,
    @SerialName("running_jobs") val runningJobs: Double,
    /** Jobs waiting for a runner, and how long the oldest has waited, in seconds. */
    @SerialName("queued_jobs") val queuedJobs: Double,
    @SerialName("oldest_queued_s") val oldestQueuedS: Double? = null,
    @SerialName("engine_version") val engineVersion: String,
)

/** Whether anything is wrong, today's figures and the state of the service, in one answer. */
@Serializable
data class OperatorStatus(
    @SerialName("checked_at") val checkedAt: String,
    /** What the caller may do in the console, so a client shows only the changes their role allows. */
    @SerialName("role") val role: OperatorRole,
    /** Who is asking, as the console's account menu names them: the name and email the sign-in provider gave, and their role in the instance's own words. Null for a caller that isn't a person, such as an operator token. */
    @SerialName("operator") val operator: OperatorStatusOperator? = null,
    /** Empty when everything is running. */
    @SerialName("attention") val attention: List<OperatorAttention>,
    @SerialName("today") val today: OperatorStatusToday,
    @SerialName("service") val service: OperatorStatusService,
)

@Serializable(with = OperatorAttentionKind.Serializer::class)
enum class OperatorAttentionKind(val value: String) {
    EngineNotReady("engine_not_ready"),
    DiscoveryStale("discovery_stale"),
    CostsNotSynced("costs_not_synced"),
    JobsFailing("jobs_failing"),
    JobsWaiting("jobs_waiting"),
    FundsLow("funds_low"),
    ReportsWaiting("reports_waiting"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<OperatorAttentionKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("OperatorAttentionKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): OperatorAttentionKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: OperatorAttentionKind) = encoder.encodeString(value.value)
    }
}

/** Where to deal with it. */
@Serializable(with = OperatorAttentionOpens.Serializer::class)
enum class OperatorAttentionOpens(val value: String) {
    Status("status"),
    Jobs("jobs"),
    Reports("reports"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<OperatorAttentionOpens> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("OperatorAttentionOpens", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): OperatorAttentionOpens = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: OperatorAttentionOpens) = encoder.encodeString(value.value)
    }
}

/** Something that needs the operator, as the Status screen lists it. */
@Serializable
data class OperatorAttention(
    @SerialName("kind") val kind: OperatorAttentionKind,
    /** The line to show: "3 reports are waiting". */
    @SerialName("message") val message: String,
    @SerialName("count") val count: Double? = null,
    /** Where to deal with it. */
    @SerialName("opens") val opens: OperatorAttentionOpens,
)

/** The console is open on this phone until then. */
@Serializable
data class OperatorUnlock(
    @SerialName("unlocked_until") val unlockedUntil: String,
)

@Serializable
data class OverviewStatsSeries(
    @SerialName("day") val day: String,
    @SerialName("revenue_usd") val revenueUsd: Double,
    @SerialName("wholesale_usd") val wholesaleUsd: Double,
)

@Serializable
data class OverviewStats(
    @SerialName("active_users") val activeUsers: Double,
    @SerialName("jobs_today") val jobsToday: Double,
    @SerialName("jobs_failed_today") val jobsFailedToday: Double,
    /** Credits charged, as money at the instance's rate. */
    @SerialName("revenue_usd") val revenueUsd: Double,
    @SerialName("wholesale_usd") val wholesaleUsd: Double,
    @SerialName("margin_usd") val marginUsd: Double,
    @SerialName("pending_usd") val pendingUsd: Double,
    /** True while revenue is worked out from wholesale cost at the default markup, rather than reported by the payment provider. */
    @SerialName("revenue_estimated") val revenueEstimated: Boolean,
    /** Per day, oldest first. */
    @SerialName("series") val series: List<OverviewStatsSeries>,
)

/** What every personal key here is held to. Null for each is no such rule. */
@Serializable
data class OwnApiKeysRules(
    @SerialName("max_days") val maxDays: Double? = null,
    @SerialName("limit_credits") val limitCredits: Double? = null,
    @SerialName("models") val models: List<String>? = null,
)

/** A person's keys as Studio shows them, with what it takes to change them. */
@Serializable
data class OwnApiKeys(
    @SerialName("keys") val keys: List<ApiKey>,
    /** What every personal key here is held to. Null for each is no such rule. */
    @SerialName("rules") val rules: OwnApiKeysRules,
    /** Until when a key can be made or replaced without confirming who it is again. Null when they have to first. */
    @SerialName("confirmed_until") val confirmedUntil: String? = null,
)

/** `cancelled` is one ended while it waited, which cost nothing. `uncertain` is one the engine can't say the end of. */
@Serializable(with = OwnJobState.Serializer::class)
enum class OwnJobState(val value: String) {
    Queued("queued"),
    Running("running"),
    Succeeded("succeeded"),
    Failed("failed"),
    Uncertain("uncertain"),
    Cancelled("cancelled"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<OwnJobState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("OwnJobState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): OwnJobState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: OwnJobState) = encoder.encodeString(value.value)
    }
}

/** One of a person's own jobs. */
@Serializable
data class OwnJob(
    @SerialName("id") val id: String,
    @SerialName("app") val app: String,
    /** `cancelled` is one ended while it waited, which cost nothing. `uncertain` is one the engine can't say the end of. */
    @SerialName("state") val state: OwnJobState,
    /** What the network charged, in dollars. Null until it is final, or where it can't be read. */
    @SerialName("cost_usd") val costUsd: String? = null,
    @SerialName("created_at") val createdAt: String,
    @SerialName("started_at") val startedAt: String? = null,
    @SerialName("completed_at") val completedAt: String? = null,
)

/** Someone has just confirmed that it is them. */
@Serializable
data class PersonConfirmed(
    @SerialName("confirmed_until") val confirmedUntil: String,
)

@Serializable(with = PlanInterval.Serializer::class)
enum class PlanInterval(val value: String) {
    Month("month"),
    Year("year"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<PlanInterval> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("PlanInterval", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): PlanInterval = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: PlanInterval) = encoder.encodeString(value.value)
    }
}

@Serializable
data class Plan(
    @SerialName("id") val id: String,
    @SerialName("name") val name: String,
    @SerialName("description") val description: String,
    @SerialName("price") val price: Money,
    @SerialName("interval") val interval: PlanInterval,
    @SerialName("allowance") val allowance: PlanAllowance,
    @SerialName("features") val features: List<String>,
    /** Multiplier on wholesale cost for subscribers; null uses the instance default. */
    @SerialName("markup") val markup: Double? = null,
    @SerialName("active") val active: Boolean,
)

@Serializable(with = PlanAllowancePeriod.Serializer::class)
enum class PlanAllowancePeriod(val value: String) {
    Month("month"),
    Year("year"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<PlanAllowancePeriod> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("PlanAllowancePeriod", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): PlanAllowancePeriod = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: PlanAllowancePeriod) = encoder.encodeString(value.value)
    }
}

@Serializable
data class PlanAllowance(
    /** Credits included each period. */
    @SerialName("credits") val credits: Double,
    @SerialName("period") val period: PlanAllowancePeriod,
    /** Months unused credits carry forward; 0 means they expire. */
    @SerialName("rollover_months") val rolloverMonths: Double,
)

@Serializable
data class PlanAndCreditsTopUp(
    @SerialName("min") val min: Money,
    @SerialName("max") val max: Money,
    @SerialName("credits_per_usd") val creditsPerUsd: Double,
)

@Serializable
data class PlanAndCreditsByCard(
    @SerialName("test") val test: Boolean,
)

@Serializable
data class PlanAndCreditsProvider(
    @SerialName("id") val id: String,
    @SerialName("name") val name: String,
    @SerialName("features") val features: ProviderFeatures,
)

/** The signed-in user's plan, what they could change to, and what the provider supports. */
@Serializable
data class PlanAndCredits(
    @SerialName("plan") val plan: Plan? = null,
    @SerialName("plans") val plans: List<Plan>,
    @SerialName("packs") val packs: List<CreditPack>,
    /** Top-ups of the user's own amount, or null when the provider can't take them or the operator turned them off. */
    @SerialName("top_up") val topUp: PlanAndCreditsTopUp? = null,
    /** Set where credits are paid for by card on Stripe's page, with `startPurchase`. `test` is Stripe's test mode, where nobody is charged. */
    @SerialName("by_card") val byCard: PlanAndCreditsByCard? = null,
    @SerialName("provider") val provider: PlanAndCreditsProvider,
)

/** A one-off top-up the provider sells at a fixed price. Buying one adds to the user's allocation. */
@Serializable
data class CreditPack(
    @SerialName("id") val id: String,
    @SerialName("credits") val credits: Double,
    @SerialName("price") val price: Money,
    /** Shown first and marked to users. At most one pack is. */
    @SerialName("popular") val popular: Boolean,
    /** Offered to users. Packs are withdrawn rather than deleted, so past purchases still name them. */
    @SerialName("active") val active: Boolean,
)

/** What the connected provider can do, so the UI can say so instead of failing. */
@Serializable
data class ProviderFeatures(
    @SerialName("users") val users: Boolean,
    @SerialName("grants") val grants: Boolean,
    /** More than one grant can exist, and this instance can make them. */
    @SerialName("create_grants") val createGrants: Boolean,
    /** This instance can add funding to a grant with the credentials it holds. */
    @SerialName("fund_grants") val fundGrants: Boolean,
    /** The clearinghouse takes a card for what it adds, so nobody here needs ETH. Left out by an instance older than card payments. */
    @SerialName("fund_by_card") val fundByCard: Boolean? = null,
    @SerialName("plans") val plans: Boolean,
    @SerialName("allowances") val allowances: Boolean,
    @SerialName("credit_packs") val creditPacks: Boolean,
    /** Top-ups of an amount the user chooses. */
    @SerialName("custom_top_up") val customTopUp: Boolean,
    @SerialName("invoices") val invoices: Boolean,
    @SerialName("oidc") val oidc: Boolean,
    /** Shared accounts with members and roles. */
    @SerialName("workspaces") val workspaces: Boolean,
    /** Customers made by an owner's backend. */
    @SerialName("customers") val customers: Boolean,
)

@Serializable(with = PreferencesDefaultAspect.Serializer::class)
enum class PreferencesDefaultAspect(val value: String) {
    V16x9("16:9"),
    V9x16("9:16"),
    V1x1("1:1"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<PreferencesDefaultAspect> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("PreferencesDefaultAspect", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): PreferencesDefaultAspect = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: PreferencesDefaultAspect) = encoder.encodeString(value.value)
    }
}

@Serializable
data class Preferences(
    /** Confirmed to be 18 or over. Required before adult content can be switched on. */
    @SerialName("ageConfirmed") val ageConfirmed: Boolean,
    @SerialName("adultContent") val adultContent: Boolean,
    @SerialName("confirmBeforeSpending") val confirmBeforeSpending: Boolean,
    @SerialName("enterSends") val enterSends: Boolean,
    @SerialName("defaultAspect") val defaultAspect: PreferencesDefaultAspect,
    @SerialName("defaultDuration") val defaultDuration: Double,
    /** Whether the agent is told what the person's device remembers. The memories themselves stay on each device. */
    @SerialName("memory") val memory: Boolean,
    /** Whether new memories are written as the person talks. Off leaves what is kept in use. */
    @SerialName("makeMemories") val makeMemories: Boolean,
)

/** How this instance treats what people make, in plain words. */
@Serializable
data class PrivacyDescription(
    /** Whether the instance keeps prompts and outputs on its servers. */
    @SerialName("retains_chats") val retainsChats: Boolean,
    @SerialName("tiers") val tiers: List<PrivacyTier>,
    /** Where to read the code that does what the tiers say. Absent from an instance of an earlier version. */
    @SerialName("source") val source: String? = null,
)

/** Who can see a job, per way of running the instance. The same words on every surface. */
@Serializable
data class PrivacyTier(
    @SerialName("name") val name: String,
    /** Set when the tier isn't plainly available, such as "Planned, not available". */
    @SerialName("status") val status: String? = null,
    @SerialName("summary") val summary: String,
    @SerialName("instance_sees") val instanceSees: String,
    @SerialName("compute_sees") val computeSees: String,
)

@Serializable
data class PromptStarter(
    @SerialName("id") val id: String,
    @SerialName("label") val label: String,
    @SerialName("app") val app: String,
    @SerialName("examples") val examples: List<String>,
)

/** Where to pay for a purchase of credits: a page of Stripe's. */
@Serializable
data class PurchasePage(
    @SerialName("id") val id: String,
    @SerialName("url") val url: String,
)

/** What one result of a draft would cost. */
@Serializable
data class Quote(
    @SerialName("credits") val credits: Double,
    /** The price is an estimate: the capability is charged by the time it takes. */
    @SerialName("approximate") val approximate: Boolean,
    /** Whether the account's balance covers it now. */
    @SerialName("affordable") val affordable: Boolean,
    /** What the person may still spend in this workspace this month, where they have a limit. `affordable` has it in. */
    @SerialName("limit_left") val limitLeft: Double? = null,
)

/** Where a phone can read a reported file, for a few minutes. */
@Serializable
data class ReportedFile(
    @SerialName("address") val address: String,
)

/** Open until the operator acts: dismissed leaves the result where it is; removed deletes it. A reply is only ever dismissed, since it is kept by whoever got it. */
@Serializable(with = ReportedResultState.Serializer::class)
enum class ReportedResultState(val value: String) {
    Open("open"),
    Dismissed("dismissed"),
    Removed("removed"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ReportedResultState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ReportedResultState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ReportedResultState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ReportedResultState) = encoder.encodeString(value.value)
    }
}

/** The same report as the operator reviews it. A result is private to whoever made it, so the operator can open it only while its report is open, and only with a role that decides reports. */
@Serializable
data class ReportedResult(
    @SerialName("id") val id: String,
    /** What was made. */
    @SerialName("kind") val kind: ReportedKind,
    /** What made it. Null for a reply. */
    @SerialName("app") val app: String? = null,
    @SerialName("reason") val reason: ReportReason,
    /** What the person added in their own words. */
    @SerialName("note") val note: String? = null,
    @SerialName("created_at") val createdAt: String,
    /** Open until the operator acts: dismissed leaves the result where it is; removed deletes it. A reply is only ever dismissed, since it is kept by whoever got it. */
    @SerialName("state") val state: ReportedResultState,
    /** For a report an app sent with an API key: that app's own id for whichever of its users reported it. */
    @SerialName("end_user") val endUser: String? = null,
    /** Whether it can be opened now. False once the report is decided, or its owner has deleted it. */
    @SerialName("there") val there: Boolean,
    /** The words it was made from, or the message a reply answers, while it can be opened. */
    @SerialName("prompt") val prompt: String? = null,
    /** The words of a reply, while it can be read. */
    @SerialName("reply") val reply: String? = null,
    /** Where the picture is, or a still of a video that has no file here, for a browser signed in to the console. */
    @SerialName("image") val image: String? = null,
    /** Where the video is, for a browser signed in to the console. */
    @SerialName("video") val video: String? = null,
    /** Where the sound is, for a browser signed in to the console. */
    @SerialName("audio") val audio: String? = null,
    /** The API key an app sent it with, and whose key it is. Null when a person reported it themselves, who is never named. */
    @SerialName("sent_with") val sentWith: ReportKey? = null,
)

/** What a report of something made here is about: a file in the library, or the agent's reply in a chat. */
@Serializable(with = ReportedKind.Serializer::class)
enum class ReportedKind(val value: String) {
    Video("video"),
    Image("image"),
    Audio("audio"),
    Reply("reply"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ReportedKind> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ReportedKind", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ReportedKind = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ReportedKind) = encoder.encodeString(value.value)
    }
}

/** The API key a report came with. */
@Serializable
data class ReportKey(
    /** What the key is called. */
    @SerialName("name") val name: String,
    /** Whose key it is, by id. Null for a shared key, which is no one person's. */
    @SerialName("account_id") val accountId: String? = null,
    /** Their name, where sign-in has one. */
    @SerialName("account_name") val accountName: String? = null,
)

/** Open until the operator acts: dismissed leaves the result where it is; removed deletes it. A reply is only ever dismissed, since it is kept by whoever got it. */
@Serializable(with = ResultReportState.Serializer::class)
enum class ResultReportState(val value: String) {
    Open("open"),
    Dismissed("dismissed"),
    Removed("removed"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ResultReportState> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ResultReportState", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ResultReportState = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ResultReportState) = encoder.encodeString(value.value)
    }
}

/** A report of something made here, as whoever sent it is answered. Who reported it is kept, never shown. */
@Serializable
data class ResultReport(
    @SerialName("id") val id: String,
    /** What was made. */
    @SerialName("kind") val kind: ReportedKind,
    /** What made it. Null for a reply. */
    @SerialName("app") val app: String? = null,
    @SerialName("reason") val reason: ReportReason,
    /** What the person added in their own words. */
    @SerialName("note") val note: String? = null,
    @SerialName("created_at") val createdAt: String,
    /** Open until the operator acts: dismissed leaves the result where it is; removed deletes it. A reply is only ever dismissed, since it is kept by whoever got it. */
    @SerialName("state") val state: ResultReportState,
    /** For a report an app sent with an API key: that app's own id for whichever of its users reported it. */
    @SerialName("end_user") val endUser: String? = null,
)

/** What a run or a job cost, as far as is known. */
@Serializable
data class RunCost(
    @SerialName("credits_charged") val creditsCharged: Double,
    /** Whether `credits_charged` is what it finally cost. False until the engine has settled it. */
    @SerialName("credits_final") val creditsFinal: Boolean,
)

@Serializable(with = ShowcaseItemAspect.Serializer::class)
enum class ShowcaseItemAspect(val value: String) {
    V16x9("16:9"),
    V9x16("9:16"),
    V1x1("1:1"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<ShowcaseItemAspect> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("ShowcaseItemAspect", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): ShowcaseItemAspect = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: ShowcaseItemAspect) = encoder.encodeString(value.value)
    }
}

/** An example in the instance's gallery. Instance content; no engine endpoint. */
@Serializable
data class ShowcaseItem(
    @SerialName("id") val id: String,
    @SerialName("kind") val kind: MediaKind,
    @SerialName("app") val app: String,
    @SerialName("title") val title: String,
    @SerialName("prompt") val prompt: String,
    @SerialName("aspect") val aspect: ShowcaseItemAspect,
    @SerialName("duration_seconds") val durationSeconds: Double? = null,
    /** A still of the result, when there is one. Tiles without one show `artwork`. */
    @SerialName("image") val image: String? = null,
    @SerialName("artwork") val artwork: MockArtwork,
)

@Serializable(with = StudioMediumAspects.Serializer::class)
enum class StudioMediumAspects(val value: String) {
    V16x9("16:9"),
    V9x16("9:16"),
    V1x1("1:1"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<StudioMediumAspects> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("StudioMediumAspects", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): StudioMediumAspects = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: StudioMediumAspects) = encoder.encodeString(value.value)
    }
}

@Serializable(with = StudioMediumResolutions.Serializer::class)
enum class StudioMediumResolutions(val value: String) {
    V720p("720p"),
    V1080p("1080p"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<StudioMediumResolutions> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("StudioMediumResolutions", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): StudioMediumResolutions = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: StudioMediumResolutions) = encoder.encodeString(value.value)
    }
}

@Serializable
data class StudioMediumEmpty(
    @SerialName("title") val title: String,
    @SerialName("body") val body: String,
)

/** A studio medium as the interface shows it: its modes, its settings and what its empty stage says. */
@Serializable
data class StudioMedium(
    @SerialName("kind") val kind: MediaKind,
    @SerialName("label") val label: String,
    @SerialName("aspects") val aspects: List<StudioMediumAspects>? = null,
    @SerialName("resolutions") val resolutions: List<StudioMediumResolutions>? = null,
    @SerialName("prompt_limit") val promptLimit: Double,
    /** How many results one Generate can make at once. */
    @SerialName("max_variants") val maxVariants: Double,
    @SerialName("modes") val modes: List<StudioMode>,
    @SerialName("empty") val empty: StudioMediumEmpty,
)

/** One way of working in a studio medium, resolved against what the network offers right now. */
@Serializable
data class StudioMode(
    @SerialName("value") val value: String,
    @SerialName("label") val label: String,
    @SerialName("placeholder") val placeholder: String,
    /** The placeholder for clients that can't add this mode's inputs yet. */
    @SerialName("words_placeholder") val wordsPlaceholder: String,
    /** The capability a draft in this mode runs: one on offer, or the usual one when none is. */
    @SerialName("app") val app: String,
    /** Some compute operator offers it right now; without one, Generate stays off. */
    @SerialName("available") val available: Boolean,
    @SerialName("durations") val durations: List<Double>? = null,
    /** The inputs the mode takes beside the words. Empty when nothing on offer can take one. */
    @SerialName("inputs") val inputs: List<StudioSlot>,
    /** The capability a draft runs once it has an input, when that isn't `app`. Null otherwise. */
    @SerialName("input_app") val inputApp: String? = null,
    /** Everything on offer that this mode can run. `app` is the first that needs no input. */
    @SerialName("models") val models: List<StudioModeModel>,
    /** The mode only makes sense with an input (a source to edit, references to follow). */
    @SerialName("needs_input") val needsInput: Boolean,
)

@Serializable(with = StudioSlotAccepts.Serializer::class)
enum class StudioSlotAccepts(val value: String) {
    Image("image"),
    Video("video"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<StudioSlotAccepts> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("StudioSlotAccepts", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): StudioSlotAccepts = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: StudioSlotAccepts) = encoder.encodeString(value.value)
    }
}

/** One place in a studio mode for an input: what it is for and what it takes. */
@Serializable
data class StudioSlot(
    @SerialName("role") val role: GenerationInputRole,
    @SerialName("label") val label: String,
    @SerialName("accepts") val accepts: List<StudioSlotAccepts>,
    /** Generate stays off until this one is filled. */
    @SerialName("required") val required: Boolean,
)

@Serializable
data class StudioModeModelClipSeconds(
    @SerialName("min") val min: Double,
    @SerialName("max") val max: Double,
)

/** One model a studio mode can run: what it does, what it is given, and for one that changes a video, how long that may be. */
@Serializable
data class StudioModeModel(
    @SerialName("app") val app: String,
    @SerialName("name") val name: String,
    @SerialName("description") val description: String,
    @SerialName("inputs") val inputs: List<StudioSlot>,
    /** The shortest and longest video it changes. What it makes is as long as that video. Null for one that doesn't change a video, or doesn't say. */
    @SerialName("clip_seconds") val clipSeconds: StudioModeModelClipSeconds? = null,
)

/** Leave to send one file: where to send its bytes, how, and until when. */
@Serializable
data class UploadTicket(
    @SerialName("id") val id: String,
    /** Where to send the file. The address is its own permission: send no sign-in with it. It is on the instance's storage service, or starts with "/" when the instance itself takes the file. */
    @SerialName("url") val url: String,
    @SerialName("method") val method: String,
    /** Headers to send with the file, exactly as given. */
    @SerialName("headers") val headers: Map<String, String>,
    @SerialName("max_bytes") val maxBytes: Double,
    /** Until when the address is good. Ask again after that. */
    @SerialName("expires_at") val expiresAt: String,
)

/** What a user has spent: totals by capability, and their recent jobs. */
@Serializable
data class Usage(
    @SerialName("summary") val summary: UsageSummary,
    @SerialName("entries") val entries: List<UsageEntry>,
)

@Serializable
data class UsageSummaryByApp(
    @SerialName("app") val app: String,
    @SerialName("credits") val credits: Double,
    @SerialName("jobs") val jobs: Double,
)

@Serializable
data class UsageSummary(
    @SerialName("credits") val credits: Double,
    @SerialName("wholesale") val wholesale: Money,
    @SerialName("jobs") val jobs: Double,
    @SerialName("by_app") val byApp: List<UsageSummaryByApp>,
)

@Serializable(with = UsageEntryStatus.Serializer::class)
enum class UsageEntryStatus(val value: String) {
    Delivered("delivered"),
    FailedAfterPayment("failed_after_payment"),
    Pending("pending"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<UsageEntryStatus> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("UsageEntryStatus", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): UsageEntryStatus = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: UsageEntryStatus) = encoder.encodeString(value.value)
    }
}

@Serializable
data class UsageEntry(
    @SerialName("id") val id: String,
    /** The account that was charged: a person, or a workspace. */
    @SerialName("user_id") val userId: String,
    /** The person who ran it. On a personal account that is the account's own id; null when an API key ran it. */
    @SerialName("member_id") val memberId: String? = null,
    /** The API key that ran it, or null when a person did. */
    @SerialName("key_id") val keyId: String? = null,
    @SerialName("app") val app: String,
    /** What the network charged. */
    @SerialName("wholesale") val wholesale: Money,
    /** What the user was charged, in credits. */
    @SerialName("credits") val credits: Double,
    @SerialName("status") val status: UsageEntryStatus,
    @SerialName("created_at") val createdAt: String,
)

/** Paused by the operator: nobody can spend from it. Its members' own accounts are untouched. */
@Serializable(with = WorkspaceStatus.Serializer::class)
enum class WorkspaceStatus(val value: String) {
    Active("active"),
    Paused("paused"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<WorkspaceStatus> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("WorkspaceStatus", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): WorkspaceStatus = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: WorkspaceStatus) = encoder.encodeString(value.value)
    }
}

/** Whose money it spends: the instance's own, for the company's workspaces, or its customer's. Absent from an instance of an earlier version. */
@Serializable(with = WorkspacePaidBy.Serializer::class)
enum class WorkspacePaidBy(val value: String) {
    Instance("instance"),
    Customer("customer"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<WorkspacePaidBy> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("WorkspacePaidBy", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): WorkspacePaidBy = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: WorkspacePaidBy) = encoder.encodeString(value.value)
    }
}

/** What everyone works in, and what pays: one person's, a team's, or the company's that runs the instance. Its id is an account id: it has an allocation, a plan and usage exactly as a person's id does, so `budgets`, `plans` and `usage` take it unchanged. */
@Serializable
data class Workspace(
    @SerialName("id") val id: String,
    @SerialName("name") val name: String,
    /** Paused by the operator: nobody can spend from it. Its members' own accounts are untouched. */
    @SerialName("status") val status: WorkspaceStatus,
    @SerialName("owner_id") val ownerId: String,
    /** Whose money it spends: the instance's own, for the company's workspaces, or its customer's. Absent from an instance of an earlier version. */
    @SerialName("paid_by") val paidBy: WorkspacePaidBy? = null,
    @SerialName("member_count") val memberCount: Double,
    @SerialName("created_at") val createdAt: String,
)

/** The workspace the person is working in, as their role lets them see it. */
@Serializable
data class WorkspaceDetail(
    @SerialName("workspace") val workspace: Workspace,
    @SerialName("role") val role: WorkspaceRole,
    /** The reader's own user id, so a screen can mark "you". */
    @SerialName("viewer_id") val viewerId: String,
    @SerialName("members") val members: List<WorkspaceMemberRow>,
    /** Invitations waiting for an answer. Empty for someone who can't manage members. */
    @SerialName("invitations") val invitations: List<WorkspaceInvitation>,
)

/** A member with what they used. The figures are null for other people when the reader may see only their own. */
@Serializable
data class WorkspaceMemberRow(
    @SerialName("workspace_id") val workspaceId: String,
    @SerialName("user_id") val userId: String,
    @SerialName("name") val name: String,
    @SerialName("email") val email: String? = null,
    @SerialName("role") val role: WorkspaceRole,
    @SerialName("joined_at") val joinedAt: String,
    @SerialName("credits") val credits: Double? = null,
    @SerialName("jobs") val jobs: Double? = null,
    @SerialName("last_used_at") val lastUsedAt: String? = null,
    /** The most they may spend in a calendar month, and what they have spent of it, in credits. Null: no limit, or someone else's that the reader isn't told of. */
    @SerialName("limit") val limit: MemberLimit? = null,
)

/** Someone's limit for a calendar month, and what they have spent of it since the month began. Both in credits. */
@Serializable
data class MemberLimit(
    @SerialName("credits") val credits: Double,
    @SerialName("spent") val spent: Double,
)

/** The role the person joins with. Ownership is transferred, never invited. */
@Serializable(with = WorkspaceInvitationRole.Serializer::class)
enum class WorkspaceInvitationRole(val value: String) {
    Admin("admin"),
    Member("member"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<WorkspaceInvitationRole> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("WorkspaceInvitationRole", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): WorkspaceInvitationRole = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: WorkspaceInvitationRole) = encoder.encodeString(value.value)
    }
}

@Serializable(with = WorkspaceInvitationStatus.Serializer::class)
enum class WorkspaceInvitationStatus(val value: String) {
    Pending("pending"),
    Accepted("accepted"),
    Declined("declined"),
    Revoked("revoked"),
    Expired("expired"),

    /** A value this build doesn't know, from a newer instance. */
    Unknown("");

    object Serializer : KSerializer<WorkspaceInvitationStatus> {
        override val descriptor: SerialDescriptor = PrimitiveSerialDescriptor("WorkspaceInvitationStatus", PrimitiveKind.STRING)
        override fun deserialize(decoder: Decoder): WorkspaceInvitationStatus = decoder.decodeString().let { value -> entries.firstOrNull { it.value == value } ?: Unknown }
        override fun serialize(encoder: Encoder, value: WorkspaceInvitationStatus) = encoder.encodeString(value.value)
    }
}

@Serializable
data class WorkspaceInvitation(
    @SerialName("id") val id: String,
    @SerialName("workspace_id") val workspaceId: String,
    @SerialName("workspace_name") val workspaceName: String,
    /** Whose invitation it is. With one, only an account with that address can answer it; without, whoever has the link. */
    @SerialName("email") val email: String? = null,
    /** The role the person joins with. Ownership is transferred, never invited. */
    @SerialName("role") val role: WorkspaceInvitationRole,
    /** The inviting member's id and name. */
    @SerialName("invited_by") val invitedBy: String,
    @SerialName("invited_by_name") val invitedByName: String,
    /** What the invitation link carries. Whoever holds it can answer the invitation. */
    @SerialName("token") val token: String,
    @SerialName("created_at") val createdAt: String,
    @SerialName("expires_at") val expiresAt: String,
    @SerialName("status") val status: WorkspaceInvitationStatus,
)

@Serializable
data class WorkspaceMember(
    @SerialName("workspace_id") val workspaceId: String,
    @SerialName("user_id") val userId: String,
    @SerialName("name") val name: String,
    @SerialName("email") val email: String? = null,
    @SerialName("role") val role: WorkspaceRole,
    @SerialName("joined_at") val joinedAt: String,
)
