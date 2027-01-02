// Generated from docs/mobile/openapi.json by packages/mobile-codegen.
// Do not edit: change apps/web/lib/public-api/operations.ts or the API client's types and run `pnpm mobile:generate`.

import Foundation

/// The accounts a person can work in from an app, which one they are in, and the invitations waiting for them.
struct AccountList: Codable, Sendable, Hashable {
    /// The id of the account every other call acts in.
    var current: String
    /// The person's own first, then by name.
    var accounts: [AccountSummary]
    var invitations: [AccountInvitation]
    /// Whether the provider has workspaces at all. When false everyone has one account and nothing to switch to.
    var workspacesSupported: Bool

    enum CodingKeys: String, CodingKey {
        case current
        case accounts
        case invitations
        case workspacesSupported = "workspaces_supported"
    }
}

enum AccountSummaryKind: String, Codable, Sendable, Hashable, CaseIterable {
    case personal = "personal"
    case workspace = "workspace"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Whose money it spends. The instance's own where its owner pays, and in the company's workspace. Absent from an instance of an earlier version.
enum AccountSummaryPaidBy: String, Codable, Sendable, Hashable, CaseIterable {
    case instance = "instance"
    case customer = "customer"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

enum AccountSummaryStatus: String, Codable, Sendable, Hashable, CaseIterable {
    case active = "active"
    case paused = "paused"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// An account the signed-in person can work in: a workspace, or their own where the provider has no workspaces.
struct AccountSummary: Codable, Sendable, Hashable {
    var id: String
    var kind: AccountSummaryKind
    /// The workspace's name, which is the person's name until they change it.
    var name: String
    /// Whose money it spends. The instance's own where its owner pays, and in the company's workspace. Absent from an instance of an earlier version.
    var paidBy: AccountSummaryPaidBy?
    /// The person's role in it. They own the one they start in.
    var role: WorkspaceRole
    var credits: Double
    /// Set where the person is a member and isn't told what is left: `credits` is then zero and means nothing.
    var withheld: Bool?
    /// What they may still spend this month, where they have a limit of their own. Said only of the workspace they are in.
    var limitLeft: Double?
    /// Set for its owner and admins when a tenth or less of what was added is left.
    var low: Bool?
    var status: AccountSummaryStatus
    var memberCount: Double

    enum CodingKeys: String, CodingKey {
        case id
        case kind
        case name
        case paidBy = "paid_by"
        case role
        case credits
        case withheld
        case limitLeft = "limit_left"
        case low
        case status
        case memberCount = "member_count"
    }
}

enum WorkspaceRole: String, Codable, Sendable, Hashable, CaseIterable {
    case owner = "owner"
    case admin = "admin"
    case member = "member"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

enum AccountInvitationRole: String, Codable, Sendable, Hashable, CaseIterable {
    case admin = "admin"
    case member = "member"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// An invitation to a workspace, as an app is told of it: what it is for and who sent it, never the link that answers it.
struct AccountInvitation: Codable, Sendable, Hashable {
    var id: String
    var workspaceName: String
    var invitedByName: String
    var role: AccountInvitationRole
    var expiresAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case workspaceName = "workspace_name"
        case invitedByName = "invited_by_name"
        case role
        case expiresAt = "expires_at"
    }
}

/// A language model the agent can run on: one app serving it, with what the menu needs to show.
struct AgentModel: Codable, Sendable, Hashable {
    var app: String
    /// The model's id, e.g. `qwen3.8-27b`.
    var model: String
    var contextTokens: Double?
    /// No runner is free right now, so a job would queue.
    var busy: Bool

    enum CodingKeys: String, CodingKey {
        case app
        case model
        case contextTokens = "context_tokens"
        case busy
    }
}

/// One row of the agent's model menu: a language model, however many apps serve it. Named by the same rules as the web's menu, so every client lists models the same way.
struct AgentModelEntry: Codable, Sendable, Hashable {
    /// The app to send as `agent_model`: the copy with a runner free and the most context.
    var app: String
    /// Other apps serving the same model.
    var also: [String]
    /// The model's readable name, "Qwen3.8 27B".
    var name: String
    /// What sets it apart, "128K context".
    var description: String
    /// No runner is free right now, so a job would queue.
    var busy: Bool
}

/// `suspended`: held while its person's account is suspended. It works again when they are resumed. `expired`: its end date has passed. It works again if it is given a later one.
enum ApiKeyStatus: String, Codable, Sendable, Hashable, CaseIterable {
    case active = "active"
    case revoked = "revoked"
    case suspended = "suspended"
    case expired = "expired"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Who revoked it: the person whose key it is, or an operator of the instance. Null while it isn't revoked.
enum ApiKeyRevokedBy: String, Codable, Sendable, Hashable, CaseIterable {
    case owner = "owner"
    case `operator` = "operator"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct ApiKey: Codable, Sendable, Hashable {
    var id: String
    var label: String
    /// First characters only; the full key is shown once, when created.
    var prefix: String
    var createdAt: String
    var lastUsedAt: String?
    /// `suspended`: held while its person's account is suspended. It works again when they are resumed. `expired`: its end date has passed. It works again if it is given a later one.
    var status: ApiKeyStatus
    /// Who revoked it: the person whose key it is, or an operator of the instance. Null while it isn't revoked.
    var revokedBy: ApiKeyRevokedBy?
    /// In a workspace, the name of the member who made the key. Null for a personal key.
    var createdBy: String?
    /// What it may spend and has. Null for a shared key, which has a budget of its own.
    var spending: ApiKeySpending?
    /// When it stops working by itself. Null: it doesn't.
    var expiresAt: String?
    /// The only models it may run, each by its name before any size (`modelOf`). Null: every model on offer.
    var models: [String]?
    /// It was replaced, and the key before it still works until then. Null once that has stopped.
    var replacedUntil: String?
    /// The latest it can end, by what the owners of the instance hold everyone's keys to. Null: whenever its person likes.
    var endsBy: String?
    /// What it was first used for. Null until it is used, and for a key that was first used more than a day after it was made.
    var firstCall: FirstCall?

    enum CodingKeys: String, CodingKey {
        case id
        case label
        case prefix
        case createdAt = "created_at"
        case lastUsedAt = "last_used_at"
        case status
        case revokedBy = "revoked_by"
        case createdBy = "created_by"
        case spending
        case expiresAt = "expires_at"
        case models
        case replacedUntil = "replaced_until"
        case endsBy = "ends_by"
        case firstCall = "first_call"
    }
}

/// The most a key may spend in a calendar month and in a day (UTC), and what it has. A limit that is null isn't there.
struct ApiKeySpending: Codable, Sendable, Hashable {
    var limitCredits: Double?
    var dailyLimitCredits: Double?
    var spentCredits: Double
    var spentTodayCredits: Double

    enum CodingKeys: String, CodingKey {
        case limitCredits = "limit_credits"
        case dailyLimitCredits = "daily_limit_credits"
        case spentCredits = "spent_credits"
        case spentTodayCredits = "spent_today_credits"
    }
}

/// What a new key was first used for, noted for a day after it is made so that its maker can see that it works. Something it made takes the place of a call that was refused or made nothing, and is then what stays.
struct FirstCall: Codable, Sendable, Hashable {
    var at: String
    /// What it ran, or asked to. Null for a call that only read something.
    var app: String?
    /// What it was charged, or the quote while it is being made. Null for a call that made nothing.
    var creditsCharged: Double?
    /// Why nothing ran, in the words the caller was given. Null for a call that worked.
    var refused: String?

    enum CodingKeys: String, CodingKey {
        case at
        case app
        case creditsCharged = "credits_charged"
        case refused
    }
}

/// The model behind an app, read from its runners' descriptions. Media tools and other apps without a model have none.
struct AppModel: Codable, Sendable, Hashable {
    var app: String
    /// The model's id as its runners report it, e.g. `qwen3.8-27b`. Several runners with different models are joined with " or ".
    var model: String
    /// The largest context any of its runners allows, in tokens; `null` when none say.
    var contextTokens: Double?

    enum CodingKeys: String, CodingKey {
        case app
        case model
        case contextTokens = "context_tokens"
    }
}

/// A browser signed in to the instance on the web, with its own session that can be ended from anywhere.
struct BrowserSession: Codable, Sendable, Hashable {
    var id: String
    /// The browser and the system it runs on, as it reported them at sign-in ("Chrome on macOS").
    var name: String
    var createdAt: String
    var lastUsedAt: String
    /// The session making this request.
    var current: Bool

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case createdAt = "created_at"
        case lastUsedAt = "last_used_at"
        case current
    }
}

/// How a discovered app reads in the interface, so every client names it the same way.
struct CapabilityLabel: Codable, Sendable, Hashable {
    var app: String
    /// What it is: "Text to video", or a language model's name.
    var name: String
    /// How it reads where it did a piece of work, with its model when known: "Text to image · FLUX.2 klein 4B".
    var work: String
}

struct CapabilityRun: Codable, Sendable, Hashable {
    var creditsCharged: Double
    /// Whether `credits_charged` is what it finally cost. False until the engine has settled it.
    var creditsFinal: Bool
    /// The job it ran as, to ask for its cost with once it settles. Null when no job was named.
    var jobId: String?
    var app: String
    var request: JSONValue
    var response: JSONValue
    var status: Double
    var elapsedMs: Double

    enum CodingKeys: String, CodingKey {
        case creditsCharged = "credits_charged"
        case creditsFinal = "credits_final"
        case jobId = "job_id"
        case app
        case request
        case response
        case status
        case elapsedMs = "elapsed_ms"
    }
}

/// What it makes, for one asked through create_generation. Null for one that is sent the request as written, by run_capability.
enum CatalogueModelRunMakes: String, Codable, Sendable, Hashable, CaseIterable {
    case image = "image"
    case video = "video"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct CatalogueModelRun: Codable, Sendable, Hashable {
    /// What it makes, for one asked through create_generation. Null for one that is sent the request as written, by run_capability.
    var makes: CatalogueModelRunMakes?
    /// A request to start from.
    var request: [String: JSONValue]
}

/// Something on offer as the interface lists it: where it is used, what it costs the person, and how it is run.
struct CatalogueModel: Codable, Sendable, Hashable {
    var offering: Offering
    /// What sort of work it does, in a few words.
    var kind: String
    /// Where the instance presents it: "Chat, Create", or "Catalogue, API and MCP only".
    var placement: String
    var price: RunPrice?
    /// How a single request runs it. Null for one that only opens a session.
    var run: CatalogueModelRun?
}

/// One row of `GET /v1/offerings`. Identity is (app, currency, unit).
struct Offering: Codable, Sendable, Hashable {
    var app: String
    var modes: [InteractionMode]
    var rateLow: RatePoint?
    var rateHigh: RatePoint?
    var rateStatus: String
    var stale: Bool
    var runnerCount: Double
    var readyCount: Double
    var observedAt: String

    enum CodingKeys: String, CodingKey {
        case app
        case modes
        case rateLow = "rate_low"
        case rateHigh = "rate_high"
        case rateStatus = "rate_status"
        case stale
        case runnerCount = "runner_count"
        case readyCount = "ready_count"
        case observedAt = "observed_at"
    }
}

/// Types shaped on the engine's real responses (livepeer-builder `GET /v1/offerings`, `GET /v1/allowance`). See docs/research/engine.md. Amounts are decimal strings.
enum InteractionMode: String, Codable, Sendable, Hashable, CaseIterable {
    case singleShot = "single-shot"
    case persistent = "persistent"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct RatePoint: Codable, Sendable, Hashable {
    var amount: String
    var currency: String
    var unit: String
    var priceUsd: String?
    var source: String
    var observedAt: String
    var observedBy: String

    enum CodingKeys: String, CodingKey {
        case amount
        case currency
        case unit
        case priceUsd = "price_usd"
        case source
        case observedAt = "observed_at"
        case observedBy = "observed_by"
    }
}

/// One price for each run, or by the time it takes.
enum RunPricePer: String, Codable, Sendable, Hashable, CaseIterable {
    case run = "run"
    case hour = "hour"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// What a run costs the person, in credits: the least and, where compute operators differ, the most.
struct RunPrice: Codable, Sendable, Hashable {
    var credits: Double
    var most: Double?
    /// One price for each run, or by the time it takes.
    var per: RunPricePer
}

enum CharacterVisibility: String, Codable, Sendable, Hashable, CaseIterable {
    case `private` = "private"
    case `public` = "public"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct Character: Codable, Sendable, Hashable {
    var slug: String
    var name: String
    var tagline: String
    var description: String
    /// How the character opens a conversation.
    var greeting: String
    /// How they look, in words: what a model is told when it draws them. Empty falls back to the description.
    var look: String
    /// The handle it was shared under. Empty on an instance that keeps characters, where the maker isn't shown.
    var author: String
    var visibility: CharacterVisibility
    /// In a workspace, whether everyone in it may use them. A public one is everyone's already.
    var shared: Bool?
    var mature: Bool
    /// Can take a live voice or video call.
    var calls: Bool
    var tags: [String]
    var rating: Double
    var chats: Double
    var mine: Bool
    /// A portrait, when there is one. Without one, `artwork` stands in with the name's initial.
    var image: String?
    /// Their pictures, the portrait first. At most four.
    var pictures: [CharacterPicture]
    var artwork: MockArtwork
}

/// One picture of a character: the file's id, and the address it is read at.
struct CharacterPicture: Codable, Sendable, Hashable {
    var id: String
    var url: String
}

/// Stand-in artwork for mocked media, until real outputs exist.
struct MockArtwork: Codable, Sendable, Hashable {
    var hues: [Double]
    var seed: Double
}

/// A character someone blocked: it, and everything else by its author, is hidden from them.
struct CharacterBlock: Codable, Sendable, Hashable {
    var characterSlug: String
    var author: String

    enum CodingKeys: String, CodingKey {
        case characterSlug = "character_slug"
        case author
    }
}

enum CharacterCallMode: String, Codable, Sendable, Hashable, CaseIterable {
    case voice = "voice"
    case video = "video"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

enum CharacterCallState: String, Codable, Sendable, Hashable, CaseIterable {
    case connected = "connected"
    case ended = "ended"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct CharacterCall: Codable, Sendable, Hashable {
    var id: String
    var characterSlug: String
    var mode: CharacterCallMode
    var state: CharacterCallState
    var startedAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case characterSlug = "character_slug"
        case mode
        case state
        case startedAt = "started_at"
    }
}

/// Open until the operator acts: dismissed leaves the character up; hidden takes it off the instance.
enum CharacterReportState: String, Codable, Sendable, Hashable, CaseIterable {
    case open = "open"
    case dismissed = "dismissed"
    case hidden = "hidden"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// A report of a public character, as the operator reviews it. Who reported it is kept, never shown.
struct CharacterReport: Codable, Sendable, Hashable {
    var id: String
    var characterSlug: String
    var characterName: String
    var author: String
    var reason: ReportReason
    /// What the person added in their own words.
    var note: String?
    var createdAt: String
    /// Open until the operator acts: dismissed leaves the character up; hidden takes it off the instance.
    var state: CharacterReportState

    enum CodingKeys: String, CodingKey {
        case id
        case characterSlug = "character_slug"
        case characterName = "character_name"
        case author
        case reason
        case note
        case createdAt = "created_at"
        case state
    }
}

/// Why someone reported a character, or something they made.
enum ReportReason: String, Codable, Sendable, Hashable, CaseIterable {
    case sexual = "sexual"
    case hateful = "hateful"
    case violent = "violent"
    case impersonation = "impersonation"
    case spam = "spam"
    case other = "other"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// What memory can do right now (`docs/memory.md`).
struct ChatAvailabilityMemory: Codable, Sendable, Hashable {
    /// Whether memories can be written from a conversation, which takes a language model.
    var extract: Bool
    /// Whether vectors can be made. Without them a device finds its memories by keyword alone.
    var embeddings: Bool
}

/// Whether the agent has a language model to answer with right now.
struct ChatAvailability: Codable, Sendable, Hashable {
    /// False when no language model is on offer: a message that needs one would be answered with "chat isn't available".
    var available: Bool
    /// What memory can do right now (`docs/memory.md`).
    var memory: ChatAvailabilityMemory
}

enum ComputeOperatorStatus: String, Codable, Sendable, Hashable, CaseIterable {
    case allowed = "allowed"
    case blocked = "blocked"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// An operator's view of one compute operator, derived from the jobs it served.
struct ComputeOperator: Codable, Sendable, Hashable {
    var orchestratorUrl: String
    var runners: Double
    var apps: [String]
    var jobs: Double
    var failures: Double
    var medianResponseMs: Double?
    var status: ComputeOperatorStatus

    enum CodingKeys: String, CodingKey {
        case orchestratorUrl = "orchestrator_url"
        case runners
        case apps
        case jobs
        case failures
        case medianResponseMs = "median_response_ms"
        case status
    }
}

/// An agent someone connected by signing in, which makes things as them until they disconnect it.
struct ConnectedAgent: Codable, Sendable, Hashable {
    var id: String
    /// What the agent calls itself ("Claude Code").
    var name: String
    var createdAt: String
    var lastUsedAt: String
    /// The most it may spend in a calendar month (UTC). Null: no limit of its own.
    var limitCredits: Double?
    /// The most it may spend in a day (UTC). Null: no daily limit.
    var dailyLimitCredits: Double?
    /// What it has made this month counts for this much.
    var spentCredits: Double
    /// What it has made today counts for this much.
    var spentTodayCredits: Double

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case createdAt = "created_at"
        case lastUsedAt = "last_used_at"
        case limitCredits = "limit_credits"
        case dailyLimitCredits = "daily_limit_credits"
        case spentCredits = "spent_credits"
        case spentTodayCredits = "spent_today_credits"
    }
}

struct Conversation: Codable, Sendable, Hashable {
    var id: String
    var title: String
    var updatedAt: String
    var messages: [Message]

    enum CodingKeys: String, CodingKey {
        case id
        case title
        case updatedAt = "updated_at"
        case messages
    }
}

enum Message: Codable, Sendable, Hashable {
    case user(UserMessage)
    case agent(AgentMessage)

    private enum Discriminator: String, CodingKey { case role = "role" }

    init(from decoder: Decoder) throws {
        let kind = try decoder.container(keyedBy: Discriminator.self).decode(String.self, forKey: .role)
        switch kind {
        case "user": self = .user(try UserMessage(from: decoder))
        case "agent": self = .agent(try AgentMessage(from: decoder))
        default: throw DecodingError.dataCorrupted(.init(codingPath: decoder.codingPath, debugDescription: "Unknown Message role: \(kind)"))
        }
    }

    func encode(to encoder: Encoder) throws {
        switch self {
        case .user(let value): try value.encode(to: encoder)
        case .agent(let value): try value.encode(to: encoder)
        }
    }
}

struct UserMessage: Codable, Sendable, Hashable {
    var id: String
    var role: String
    var text: String
    /// What was attached. Absent when nothing was, and in messages kept before it was.
    var attachments: [AttachedMedia]?
    /// The character the message asked to put on screen, if any.
    var cast: CharacterCast?
    /// The language model the user picked to run the agent; `null` was Auto.
    var agentModel: String?
    var createdAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case role
        case text
        case attachments
        case cast
        case agentModel = "agent_model"
        case createdAt = "created_at"
    }
}

enum AttachedMediaAspect: String, Codable, Sendable, Hashable, CaseIterable {
    case v16x9 = "16:9"
    case v9x16 = "9:16"
    case v1x1 = "1:1"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// A picture or a video that went with a message, as the conversation shows it.
struct AttachedMedia: Codable, Sendable, Hashable {
    /// Its library id.
    var id: String
    var kind: MediaKind
    var title: String
    var aspect: AttachedMediaAspect
    var image: String?
    var video: String?
    var artwork: MockArtwork
}

enum MediaKind: String, Codable, Sendable, Hashable, CaseIterable {
    case video = "video"
    case image = "image"
    case audio = "audio"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Who a request puts on screen: just enough of a character to show and to start a shot from.
struct CharacterCast: Codable, Sendable, Hashable {
    var slug: String
    var name: String
    /// A portrait, when there is one. Without one, `artwork` stands in with the name's initial.
    var image: String?
}

enum AgentMessageState: String, Codable, Sendable, Hashable, CaseIterable {
    case working = "working"
    case done = "done"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct AgentMessage: Codable, Sendable, Hashable {
    var id: String
    var role: String
    var state: AgentMessageState
    var steps: [AgentStep]
    /// The reply, once the agent has finished.
    var text: String?
    /// Generations produced in this turn; each can be opened in the studio.
    var generationIds: [String]
    /// Set when the turn analysed a video.
    var analysis: VideoAnalysis?
    /// What the console's chat read for its answer. Never on a Studio reply.
    var found: Found?
    /// Something priced and waiting for a yes, in the console's chat.
    var offer: Offer?
    /// A change to the instance, in the console's chat. It is made only when the person presses for it.
    var change: ChangeOffer?
    var elapsedMs: Double
    var createdAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case role
        case state
        case steps
        case text
        case generationIds = "generation_ids"
        case analysis
        case found
        case offer
        case change
        case elapsedMs = "elapsed_ms"
        case createdAt = "created_at"
    }
}

enum AgentStepKind: String, Codable, Sendable, Hashable, CaseIterable {
    case plan = "plan"
    case tool = "tool"
    case review = "review"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// One thing the agent did: a decision, a tool call against a capability, or a review of its own output.
struct AgentStep: Codable, Sendable, Hashable {
    var id: String
    var kind: AgentStepKind
    var title: String
    var detail: String
    /// The capability called, for tool and review steps.
    var app: String?
    var state: AgentStepState
}

enum AgentStepState: String, Codable, Sendable, Hashable, CaseIterable {
    case pending = "pending"
    case running = "running"
    case done = "done"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct VideoAnalysis: Codable, Sendable, Hashable {
    var summary: String
    var moments: [VideoMoment]
    var tags: [String]
}

/// A moment an understanding capability found in a video.
struct VideoMoment: Codable, Sendable, Hashable {
    var atSeconds: Double
    var label: String

    enum CodingKeys: String, CodingKey {
        case atSeconds = "at_seconds"
        case label
    }
}

/// Where the rest of it is in the console, and what the way there is called.
struct FoundMore: Codable, Sendable, Hashable {
    var label: String
    var href: String
}

struct Found: Codable, Sendable, Hashable {
    var rows: [FoundRow]
    /// Where the rest of it is in the console, and what the way there is called.
    var more: FoundMore?
    /// The jobs the answer is about, by id.
    var jobs: [String]
    /// Where a newer version is started from, when the question was about that.
    var update: UpdateOffer?
}

/// A line of what the console's chat found: a job, a person or a model, with its figure.
struct FoundRow: Codable, Sendable, Hashable {
    var label: String
    var note: String?
    var value: String
    /// The model it is about, for its mark.
    var app: String?
    /// The job it is, by id, where it is one.
    var job: String?
    /// What pressing it says, where it is one of the things a question is about.
    var says: String?
    /// What a program wrote, behind a press, where it is something that went wrong.
    var lines: [FoundLine]?
}

/// A line of a program's log, with what is private taken out.
struct FoundLine: Codable, Sendable, Hashable {
    var at: String
    var text: String
}

/// A newer version of a part of the instance.
struct UpdateOffer: Codable, Sendable, Hashable {
    var title: String
    var effect: String
    /// Where it is started, on GitHub.
    var href: String?
    /// What to paste on the server, where it is started there.
    var command: String?
    /// The version the button here installs, where the server has the helper that does it.
    var version: String?
}

enum OfferKind: String, Codable, Sendable, Hashable, CaseIterable {
    case image = "image"
    case video = "video"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// What a picture or a video would be, and its price in words.
struct Offer: Codable, Sendable, Hashable {
    var kind: OfferKind
    var prompt: String
    var spec: String
    var price: String
}

enum ChangeOfferState: String, Codable, Sendable, Hashable, CaseIterable {
    case waiting = "waiting"
    case made = "made"
    case declined = "declined"
    case sent = "sent"
    case gone = "gone"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// What the team answered one that was sent. Null until they do.
enum ChangeOfferAnswer: String, Codable, Sendable, Hashable, CaseIterable {
    case approved = "approved"
    case declined = "declined"
    case expired = "expired"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// A change to the instance that the console's chat offers. What it is made to was found by the host and not by the model. Sent: it was put to the team by someone whose role doesn't allow it.
struct ChangeOffer: Codable, Sendable, Hashable {
    var change: AgentProposalChange
    /// A model's name on the network, an account's id, a job's, or one of the instance's programs.
    var target: String
    var amount: Double?
    /// "switch off Text to video".
    var asks: String
    /// "switched off Text to video".
    var did: String
    /// What it means for people, in a sentence or two.
    var effect: String
    var state: ChangeOfferState
    /// What the team answered one that was sent. Null until they do.
    var answer: ChangeOfferAnswer?
}

/// A change that can be proposed: by an agent on the team, or in the console's chat. An agent proposes none that restarts something.
enum AgentProposalChange: String, Codable, Sendable, Hashable, CaseIterable {
    case switchModelOff = "switch_model_off"
    case switchModelOn = "switch_model_on"
    case setMarkup = "set_markup"
    case suspendAccount = "suspend_account"
    case resumeAccount = "resume_account"
    case addCredit = "add_credit"
    case cancelJob = "cancel_job"
    case restartProgram = "restart_program"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct ConversationSummary: Codable, Sendable, Hashable {
    var id: String
    var title: String
    var updatedAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case title
        case updatedAt = "updated_at"
    }
}

struct CostSummaryByClass: Codable, Sendable, Hashable {
    var delivered: Fees
    var failedAfterPayment: Fees
    var uncertain: Fees
    var pending: Fees

    enum CodingKeys: String, CodingKey {
        case delivered
        case failedAfterPayment = "failed_after_payment"
        case uncertain
        case pending
    }
}

struct CostSummaryByApp: Codable, Sendable, Hashable {
    var delivered: Fees?
    var failedAfterPayment: Fees?
    var uncertain: Fees?
    var pending: Fees?

    enum CodingKeys: String, CodingKey {
        case delivered
        case failedAfterPayment = "failed_after_payment"
        case uncertain
        case pending
    }
}

/// `GET /v1/costs/summary`.
struct CostSummary: Codable, Sendable, Hashable {
    var start: String
    var end: String
    var byClass: CostSummaryByClass
    var jobsWithCost: Double
    var jobsPending: Double
    var byApp: [String: CostSummaryByApp]

    enum CodingKeys: String, CodingKey {
        case start
        case end
        case byClass = "by_class"
        case jobsWithCost = "jobs_with_cost"
        case jobsPending = "jobs_pending"
        case byApp = "by_app"
    }
}

struct Fees: Codable, Sendable, Hashable {
    var feeEth: String
    var feeUsd: String?
    var rowCount: Double

    enum CodingKeys: String, CodingKey {
        case feeEth = "fee_eth"
        case feeUsd = "fee_usd"
        case rowCount = "row_count"
    }
}

/// `suspended`: held while its person's account is suspended. It works again when they are resumed. `expired`: its end date has passed. It works again if it is given a later one.
enum CreatedApiKeyStatus: String, Codable, Sendable, Hashable, CaseIterable {
    case active = "active"
    case revoked = "revoked"
    case suspended = "suspended"
    case expired = "expired"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Who revoked it: the person whose key it is, or an operator of the instance. Null while it isn't revoked.
enum CreatedApiKeyRevokedBy: String, Codable, Sendable, Hashable, CaseIterable {
    case owner = "owner"
    case `operator` = "operator"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct CreatedApiKey: Codable, Sendable, Hashable {
    var id: String
    var label: String
    /// First characters only; the full key is shown once, when created.
    var prefix: String
    var createdAt: String
    var lastUsedAt: String?
    /// `suspended`: held while its person's account is suspended. It works again when they are resumed. `expired`: its end date has passed. It works again if it is given a later one.
    var status: CreatedApiKeyStatus
    /// Who revoked it: the person whose key it is, or an operator of the instance. Null while it isn't revoked.
    var revokedBy: CreatedApiKeyRevokedBy?
    /// In a workspace, the name of the member who made the key. Null for a personal key.
    var createdBy: String?
    /// What it may spend and has. Null for a shared key, which has a budget of its own.
    var spending: ApiKeySpending?
    /// When it stops working by itself. Null: it doesn't.
    var expiresAt: String?
    /// The only models it may run, each by its name before any size (`modelOf`). Null: every model on offer.
    var models: [String]?
    /// It was replaced, and the key before it still works until then. Null once that has stopped.
    var replacedUntil: String?
    /// The latest it can end, by what the owners of the instance hold everyone's keys to. Null: whenever its person likes.
    var endsBy: String?
    /// What it was first used for. Null until it is used, and for a key that was first used more than a day after it was made.
    var firstCall: FirstCall?
    /// The full key. Returned once.
    var secret: String

    enum CodingKeys: String, CodingKey {
        case id
        case label
        case prefix
        case createdAt = "created_at"
        case lastUsedAt = "last_used_at"
        case status
        case revokedBy = "revoked_by"
        case createdBy = "created_by"
        case spending
        case expiresAt = "expires_at"
        case models
        case replacedUntil = "replaced_until"
        case endsBy = "ends_by"
        case firstCall = "first_call"
        case secret
    }
}

/// A user's balance in credits: their allocation's available amount after the instance's markup rule.
struct CreditBalance: Codable, Sendable, Hashable {
    var credits: Double
    /// Set for a member of a workspace, who isn't told what is left: every amount here is then zero and means nothing.
    var withheld: Bool?
    var allowance: BudgetSummary
}

/// A user's budget in the provider's currency: what was granted, spent and is left.
struct BudgetSummary: Codable, Sendable, Hashable {
    var granted: String
    var spent: String
    var available: String
    var currency: String
}

enum CreditPurchaseState: String, Codable, Sendable, Hashable, CaseIterable {
    case unpaid = "unpaid"
    case expired = "expired"
    case adding = "adding"
    case added = "added"
    case needsPerson = "needs_person"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// A purchase of credits by card. `adding` is paid and on its way. `needs_person` is paid, and whoever runs the instance has to look at it.
struct CreditPurchase: Codable, Sendable, Hashable {
    var id: String
    var state: CreditPurchaseState
    var amount: Money
    var credits: Double
}

/// The payment and identity provider behind the engine, in the engine's terms: grants fund allocations, an allocation is a user's budget, usage is what was spent, a plan is the provider's plan. Nothing here is a second ledger: every amount is read from the provider.
struct Money: Codable, Sendable, Hashable {
    /// Decimal string, as the engine and providers report amounts.
    var amount: String
    var currency: String
}

struct CustomerCosts: Codable, Sendable, Hashable {
    /// Most spent first.
    var customers: [CustomerCost]
    /// The first job there is a record of. Null with none. Anything run before it was never counted.
    var since: String?
}

/// What one customer of one shared key cost over a time.
struct CustomerCost: Codable, Sendable, Hashable {
    var accountId: String
    var customer: String?
    /// Jobs that were paid for.
    var jobs: Double
    var costUsd: Double
    var failedUsd: Double
    /// Jobs whose cost isn't final, which are in none of the others.
    var pending: Double

    enum CodingKeys: String, CodingKey {
        case accountId = "account_id"
        case customer
        case jobs
        case costUsd = "cost_usd"
        case failedUsd = "failed_usd"
        case pending
    }
}

/// The answer to a delete.
struct Deleted: Codable, Sendable, Hashable {
    var deleted: Bool
}

enum DeviceSessionPlatform: String, Codable, Sendable, Hashable, CaseIterable {
    case ios = "ios"
    case android = "android"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// A phone or tablet signed in to the instance with its own revocable session.
struct DeviceSession: Codable, Sendable, Hashable {
    var id: String
    /// The device's own name, as it reported it ("Adam's iPhone").
    var name: String
    var platform: DeviceSessionPlatform
    var createdAt: String
    var lastUsedAt: String
    /// The session making this request.
    var current: Bool

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case platform
        case createdAt = "created_at"
        case lastUsedAt = "last_used_at"
        case current
    }
}

/// A new device session. The token is shown once; the instance keeps only a keyed hash of it.
struct DeviceToken: Codable, Sendable, Hashable {
    var token: String
    var device: DeviceSession
}

/// The answer to a change that has nothing else to say.
struct Done: Codable, Sendable, Hashable {
    var ok: Bool
}

/// Vectors for some texts, in the order the texts were given.
struct Embeddings: Codable, Sendable, Hashable {
    /// The model that made them, which a device keeps beside each vector. Null when nothing can make one right now.
    var model: String?
    /// How long each vector is. 0 when there are none.
    var dimensions: Double
    /// Each vector scaled to unit length, one signed byte a number, in base64. Empty when `model` is null.
    var vectors: [String]
}

/// `GET /readyz`.
struct EngineHealth: Codable, Sendable, Hashable {
    var ready: Bool
    var discoveryFresh: Bool
    var discoveryObservedAt: String?
    var discoveryError: String?
    var costSyncAt: String?
    var costSyncError: String?
    var runningJobs: Double
    /// Async jobs waiting for a runner, and how long the oldest has waited.
    var queuedJobs: Double
    var oldestQueuedS: Double?
    /// Cost rows the last sync could not place.
    var costSyncSetAside: Double?
    /// Ended jobs whose cost stayed pending past the engine's patience, and how long ago the oldest ended.
    var costsPendingTooLong: Double?
    var oldestPendingCostS: Double?
    /// Payments signed since this process started that named no payment session, so their cost is uncertain.
    var paymentsWithoutId: Double
    /// Which half of the engine this deployment serves: `both`, `work` or `clearinghouse`.
    var role: String
    var version: String

    enum CodingKeys: String, CodingKey {
        case ready
        case discoveryFresh = "discovery_fresh"
        case discoveryObservedAt = "discovery_observed_at"
        case discoveryError = "discovery_error"
        case costSyncAt = "cost_sync_at"
        case costSyncError = "cost_sync_error"
        case runningJobs = "running_jobs"
        case queuedJobs = "queued_jobs"
        case oldestQueuedS = "oldest_queued_s"
        case costSyncSetAside = "cost_sync_set_aside"
        case costsPendingTooLong = "costs_pending_too_long"
        case oldestPendingCostS = "oldest_pending_cost_s"
        case paymentsWithoutId = "payments_without_id"
        case role
        case version
    }
}

/// `session`: a paid hold on a runner that was asked through the engine while it was open.
enum EngineJobMode: String, Codable, Sendable, Hashable, CaseIterable {
    case immediate = "immediate"
    case async = "async"
    case session = "session"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// What the failure is about, where the job has failed. Null for one that has not.
enum EngineJobCategory: String, Codable, Sendable, Hashable, CaseIterable {
    case validation = "validation"
    case access = "access"
    case capacity = "capacity"
    case execution = "execution"
    case payment = "payment"
    case reporting = "reporting"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// What is safe next, where the engine has one. `resume` for a queued job; null for one running or succeeded.
enum EngineJobRecovery: String, Codable, Sendable, Hashable, CaseIterable {
    case retry = "retry"
    case resume = "resume"
    case check = "check"
    case fixRequest = "fix_request"
    case admin = "admin"
    case final = "final"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// `GET /v1/jobs` item.
struct EngineJob: Codable, Sendable, Hashable {
    var id: String
    var actorId: String
    var tenantId: String
    var operationRef: String?
    /// `session`: a paid hold on a runner that was asked through the engine while it was open.
    var mode: EngineJobMode
    var app: String
    var capability: String?
    var model: String?
    var state: JobState
    /// What the failure is about, where the job has failed. Null for one that has not.
    var category: EngineJobCategory?
    /// What is safe next, where the engine has one. `resume` for a queued job; null for one running or succeeded.
    var recovery: EngineJobRecovery?
    var attempts: [JobAttempt]
    var failure: JobFailure?
    var result: JobResultHold?
    var createdAt: String
    /// When a worker took an async job. Null while it waits, and for an immediate job, which starts when it is created.
    var startedAt: String?
    var completedAt: String?

    enum CodingKeys: String, CodingKey {
        case id
        case actorId = "actor_id"
        case tenantId = "tenant_id"
        case operationRef = "operation_ref"
        case mode
        case app
        case capability
        case model
        case state
        case category
        case recovery
        case attempts
        case failure
        case result
        case createdAt = "created_at"
        case startedAt = "started_at"
        case completedAt = "completed_at"
    }
}

enum JobState: String, Codable, Sendable, Hashable, CaseIterable {
    case queued = "queued"
    case running = "running"
    case succeeded = "succeeded"
    case failed = "failed"
    case uncertain = "uncertain"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct JobAttemptTimings: Codable, Sendable, Hashable {
    var challengeMs: Double?
    var signingMs: Double?
    var responseMs: Double?

    enum CodingKeys: String, CodingKey {
        case challengeMs = "challenge_ms"
        case signingMs = "signing_ms"
        case responseMs = "response_ms"
    }
}

struct JobAttempt: Codable, Sendable, Hashable {
    var jobId: String
    var number: Double
    var runnerUrl: String?
    var orchestratorUrl: String?
    var allocationId: String?
    var paymentSent: Bool
    var outcome: String
    var statusCode: Double?
    var startedAt: String
    var endedAt: String?
    var timings: JobAttemptTimings?

    enum CodingKeys: String, CodingKey {
        case jobId = "job_id"
        case number
        case runnerUrl = "runner_url"
        case orchestratorUrl = "orchestrator_url"
        case allocationId = "allocation_id"
        case paymentSent = "payment_sent"
        case outcome
        case statusCode = "status_code"
        case startedAt = "started_at"
        case endedAt = "ended_at"
        case timings
    }
}

struct JobFailure: Codable, Sendable, Hashable {
    var kind: String
    var message: String
    var statusCode: Double?
    var body: String?
    var paymentSent: Bool
    var reason: String?

    enum CodingKeys: String, CodingKey {
        case kind
        case message
        case statusCode = "status_code"
        case body
        case paymentSent = "payment_sent"
        case reason
    }
}

enum JobResultHoldStorage: String, Codable, Sendable, Hashable, CaseIterable {
    case inline = "inline"
    case stored = "stored"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Where the engine has an async job's answer. Only what says whether it is still held is read: what the answer was, how large and where it is served are its owner's.
struct JobResultHold: Codable, Sendable, Hashable {
    var storage: JobResultHoldStorage
    /// When the engine drops it. Null for an answer that was never stored, or one kept as long as its job.
    var expiresAt: String?

    enum CodingKeys: String, CodingKey {
        case storage
        case expiresAt = "expires_at"
    }
}

/// An async generation job, as the instance follows it (docs/generation.md).
struct Generation: Codable, Sendable, Hashable {
    var id: String
    var state: GenerationState
    /// How far along it is, from 0 to 1, when whoever runs it says. The engine doesn't, so this is null.
    var progress: Double?
    /// How long a job like this usually takes once it starts, in seconds, when that is known.
    var typicalSeconds: Double?
    /// Exactly what was asked for.
    var request: GenerationRequest
    /// The request's inputs, each with its title and still. Empty for a job made from words alone.
    var inputs: [GenerationInput]
    /// What it costs: the quote while it is in flight, and what was really charged once `credits_final`.
    var creditsCharged: Double
    var creditsFinal: Bool
    /// Set when the state is `failed`. A cancelled job is a failed one whose code is `cancelled`.
    var failure: GenerationFailure?
    /// The library item it became, once it has succeeded and been kept.
    var mediaId: String?
    /// The instance's own address for the picture it became. Null for a video, and until there is one.
    var image: String?
    /// The instance's own address for the video it became, to play or download. Null for a picture, and until there is one.
    var video: String?
    var createdAt: String
    var artwork: MockArtwork

    enum CodingKeys: String, CodingKey {
        case id
        case state
        case progress
        case typicalSeconds = "typical_seconds"
        case request
        case inputs
        case creditsCharged = "credits_charged"
        case creditsFinal = "credits_final"
        case failure
        case mediaId = "media_id"
        case image
        case video
        case createdAt = "created_at"
        case artwork
    }
}

enum GenerationState: String, Codable, Sendable, Hashable, CaseIterable {
    case queued = "queued"
    case running = "running"
    case succeeded = "succeeded"
    case failed = "failed"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

enum GenerationRequestAspect: String, Codable, Sendable, Hashable, CaseIterable {
    case v16x9 = "16:9"
    case v9x16 = "9:16"
    case v1x1 = "1:1"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct GenerationRequest: Codable, Sendable, Hashable {
    var kind: MediaKind
    var app: String
    var prompt: String
    var aspect: GenerationRequestAspect
    /// Video and audio only.
    var durationSeconds: Double?
    /// Video only.
    var resolution: VideoResolution?
    var negativePrompt: String?
    /// Image-to-video only: the image the shot starts from, such as a character's portrait.
    var firstFrame: String?
    /// Image-to-video only: the image the shot ends on.
    var lastFrame: String?
    /// Images the result should follow: a subject, a place, a style.
    var references: [String]?
    /// The video or picture to change. Video-to-video and image-edit can't run without one.
    var source: String?
    /// From a shared key only: the app's own id for whichever of its customers this is for.
    var customer: String?

    enum CodingKeys: String, CodingKey {
        case kind
        case app
        case prompt
        case aspect
        case durationSeconds = "duration_seconds"
        case resolution
        case negativePrompt = "negative_prompt"
        case firstFrame = "first_frame"
        case lastFrame = "last_frame"
        case references
        case source
        case customer
    }
}

enum VideoResolution: String, Codable, Sendable, Hashable, CaseIterable {
    case v480p = "480p"
    case v540p = "540p"
    case v720p = "720p"
    case v1080p = "1080p"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

enum GenerationInputKind: String, Codable, Sendable, Hashable, CaseIterable {
    case image = "image"
    case video = "video"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// One input a generation was made from, described for a tile when the job was made.
struct GenerationInput: Codable, Sendable, Hashable {
    var role: GenerationInputRole
    /// The library item, or null for an input given as an address.
    var mediaId: String?
    var kind: GenerationInputKind
    var title: String
    /// A still of it, when there is one.
    var image: String?

    enum CodingKeys: String, CodingKey {
        case role
        case mediaId = "media_id"
        case kind
        case title
        case image
    }
}

enum GenerationInputRole: String, Codable, Sendable, Hashable, CaseIterable {
    case firstFrame = "first_frame"
    case lastFrame = "last_frame"
    case reference = "reference"
    case source = "source"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct GenerationFailure: Codable, Sendable, Hashable {
    var code: GenerationFailureCode
    /// One sentence for the person, saying what happened and whether it cost anything.
    var message: String
}

/// Why a generation didn't finish, in words a tile can branch on. `cancelled` is the person's own doing and cost nothing; `outcome_unknown` is a job that may have been paid for and whose end nobody saw.
enum GenerationFailureCode: String, Codable, Sendable, Hashable, CaseIterable {
    case cancelled = "cancelled"
    case noCapacity = "no_capacity"
    case notAvailable = "not_available"
    case insufficientCredits = "insufficient_credits"
    case accountPaused = "account_paused"
    case failed = "failed"
    case resultTooLarge = "result_too_large"
    case resultLost = "result_lost"
    case outcomeUnknown = "outcome_unknown"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct Grant: Codable, Sendable, Hashable {
    var id: String
    var label: String
    var funded: Money
    var allocated: Money
    var spent: Money
    /// When it was made, where the provider says.
    var createdAt: String?

    enum CodingKeys: String, CodingKey {
        case id
        case label
        case funded
        case allocated
        case spent
        case createdAt = "created_at"
    }
}

/// How someone can sign in. `readable` is false when this instance can't ask its identity provider, and nothing is then listed.
struct HeldSignInMethods: Codable, Sendable, Hashable {
    var readable: Bool
    var methods: [HeldSignInMethod]
}

enum HeldSignInMethodKind: String, Codable, Sendable, Hashable, CaseIterable {
    case passkey = "passkey"
    case password = "password"
    case provider = "provider"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// A way someone can sign in to their account, as the identity provider keeps it.
struct HeldSignInMethod: Codable, Sendable, Hashable {
    var kind: HeldSignInMethodKind
    /// The provider's own id for it. Null for an account elsewhere, such as Google's, which has none.
    var id: String?
    /// The passkey's name, or the account elsewhere it is ("ada@example.com"). Null when it has none.
    var name: String?
    /// Whose account it is, for `provider`: "google". Null otherwise.
    var provider: String?
    /// When it was added, or for a password when it was last set. Null when the provider doesn't say.
    var addedAt: String?

    enum CodingKeys: String, CodingKey {
        case kind
        case id
        case name
        case provider
        case addedAt = "added_at"
    }
}

struct InstanceDescriptionLogo: Codable, Sendable, Hashable {
    /// A square mark, or null to set the name's first letter in type.
    var symbol: String?
    /// The full logo, or null to set the name in type.
    var wordmark: String?
    /// Draw the marks in the text colour, using only their shape.
    var tint: Bool
}

/// Overrides for colour tokens, per theme, keyed by token name ("primary"). Tokens not listed keep their default.
struct InstanceDescriptionTheme: Codable, Sendable, Hashable {
    var dark: [String: String]
    var light: [String: String]
}

struct InstanceDescriptionSurfaces: Codable, Sendable, Hashable {
    var app: Bool
    var console: Bool
    var api: Bool
    var mcp: Bool
    var mobile: Bool
    var mobileConsole: Bool

    enum CodingKeys: String, CodingKey {
        case app
        case console
        case api
        case mcp
        case mobile
        case mobileConsole = "mobile_console"
    }
}

/// Who pays for what runs here: `owner` is whoever runs the instance, and `merchant` is the people who use it. Absent from an instance of an earlier version.
enum InstanceDescriptionPaymentsMode: String, Codable, Sendable, Hashable, CaseIterable {
    case owner = "owner"
    case merchant = "merchant"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct InstanceDescriptionMobileIos: Codable, Sendable, Hashable {
    var bundleId: String
    var minimumVersion: String?

    enum CodingKeys: String, CodingKey {
        case bundleId = "bundle_id"
        case minimumVersion = "minimum_version"
    }
}

struct InstanceDescriptionMobileAndroid: Codable, Sendable, Hashable {
    var applicationId: String
    var minimumVersion: String?
    /// What the Android app starts Firebase Cloud Messaging with, to be given an address for alerts. None of it is secret: it ships in every Android app. Null when the instance has none.
    var firebase: InstanceFirebase?

    enum CodingKeys: String, CodingKey {
        case applicationId = "application_id"
        case minimumVersion = "minimum_version"
        case firebase
    }
}

/// The native apps built for this instance. Sign-in returns only to these; an app not listed can't sign in.
struct InstanceDescriptionMobile: Codable, Sendable, Hashable {
    var ios: InstanceDescriptionMobileIos?
    var android: InstanceDescriptionMobileAndroid?
}

enum InstanceDescriptionSignInSignUp: String, Codable, Sendable, Hashable, CaseIterable {
    case open = "open"
    case invite = "invite"
    case closed = "closed"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct InstanceDescriptionSignIn: Codable, Sendable, Hashable {
    var methods: [SignInMethodName]
    var signUp: InstanceDescriptionSignInSignUp

    enum CodingKeys: String, CodingKey {
        case methods
        case signUp = "sign_up"
    }
}

struct InstanceDescriptionContent: Codable, Sendable, Hashable {
    var characters: Bool
    var adultContent: Bool
    /// How many characters a person may make. Absent where there is no limit.
    var characterLimit: Double?

    enum CodingKeys: String, CodingKey {
        case characters
        case adultContent = "adult_content"
        case characterLimit = "character_limit"
    }
}

struct InstanceDescriptionHome: Codable, Sendable, Hashable {
    var backgroundImage: String?
    var backgroundPoster: String?
    var backgroundVideo: String?
    /// Draw a live aurora over the background image.
    var aurora: Bool

    enum CodingKeys: String, CodingKey {
        case backgroundImage = "background_image"
        case backgroundPoster = "background_poster"
        case backgroundVideo = "background_video"
        case aurora
    }
}

/// What a client needs to know about an instance before anyone signs in: how it looks, what it serves and how to sign in. Read from the instance config, so there is no engine call behind it. URLs are absolute and theme colours are sRGB hex, so a client that can't read CSS can use them as they are.
struct InstanceDescription: Codable, Sendable, Hashable {
    var apiVersion: String
    var name: String
    var logo: InstanceDescriptionLogo
    /// Overrides for colour tokens, per theme, keyed by token name ("primary"). Tokens not listed keep their default.
    var theme: InstanceDescriptionTheme
    var surfaces: InstanceDescriptionSurfaces
    /// Who pays for what runs here: `owner` is whoever runs the instance, and `merchant` is the people who use it. Absent from an instance of an earlier version.
    var paymentsMode: InstanceDescriptionPaymentsMode?
    /// How many credits are a dollar. Every balance and price is held in credits; where `payments_mode` is `owner` they are shown in dollars at this rate. Absent from an instance of an earlier version.
    var creditsPerUsd: Double?
    /// The native apps built for this instance. Sign-in returns only to these; an app not listed can't sign in.
    var mobile: InstanceDescriptionMobile
    var signIn: InstanceDescriptionSignIn
    var content: InstanceDescriptionContent
    /// Whether the instance has a name or marks of its own, rather than the ones the software comes with.
    var ownBrand: Bool?
    /// Whether everyone who signs in may open the console, rather than only the people who run the instance.
    var consoleForEveryone: Bool?
    var home: InstanceDescriptionHome

    enum CodingKeys: String, CodingKey {
        case apiVersion = "api_version"
        case name
        case logo
        case theme
        case surfaces
        case paymentsMode = "payments_mode"
        case creditsPerUsd = "credits_per_usd"
        case mobile
        case signIn = "sign_in"
        case content
        case ownBrand = "own_brand"
        case consoleForEveryone = "console_for_everyone"
        case home
    }
}

/// The public values of a Firebase project, as its settings page gives them for one Android app.
struct InstanceFirebase: Codable, Sendable, Hashable {
    var projectId: String
    var appId: String
    var apiKey: String
    var senderId: String

    enum CodingKeys: String, CodingKey {
        case projectId = "project_id"
        case appId = "app_id"
        case apiKey = "api_key"
        case senderId = "sender_id"
    }
}

/// A way to sign in that an instance can offer.
enum SignInMethodName: String, Codable, Sendable, Hashable, CaseIterable {
    case email = "email"
    case passkey = "passkey"
    case google = "google"
    case apple = "apple"
    case discord = "discord"
    case coinbase = "coinbase"
    case wallet = "wallet"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Someone who runs the instance, for the people who use it to ask.
struct InstanceOwner: Codable, Sendable, Hashable {
    var name: String
    var email: String?
}

enum KnownActorAllocationStatus: String, Codable, Sendable, Hashable, CaseIterable {
    case active = "active"
    case paused = "paused"
    case exhausted = "exhausted"
    case revoked = "revoked"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct KnownActorAllocation: Codable, Sendable, Hashable {
    var grantId: String
    var allocationId: String
    var currency: String
    var status: KnownActorAllocationStatus
    var createdAt: String
    var updatedAt: String
    var label: String

    enum CodingKeys: String, CodingKey {
        case grantId = "grant_id"
        case allocationId = "allocation_id"
        case currency
        case status
        case createdAt = "created_at"
        case updatedAt = "updated_at"
        case label
    }
}

/// `GET /v1/clearinghouse/actors` item: the tenant's allotted actors and the people an identity provider signed in.
struct KnownActor: Codable, Sendable, Hashable {
    var tenantId: String
    var actorId: String
    var label: String
    var name: String?
    var allocation: KnownActorAllocation?
    var firstSeenAt: String?
    var lastSeenAt: String?
    /// Whether the actor has been given an allocation.
    var allotted: Bool

    enum CodingKeys: String, CodingKey {
        case tenantId = "tenant_id"
        case actorId = "actor_id"
        case label
        case name
        case allocation
        case firstSeenAt = "first_seen_at"
        case lastSeenAt = "last_seen_at"
        case allotted
    }
}

enum LiveDestinationPlatform: String, Codable, Sendable, Hashable, CaseIterable {
    case youtube = "youtube"
    case twitch = "twitch"
    case custom = "custom"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct LiveDestination: Codable, Sendable, Hashable {
    var id: String
    var platform: LiveDestinationPlatform
    var label: String
    /// RTMP ingest URL.
    var url: String
    /// Last four characters of the stream key; the key itself is never returned.
    var keyHint: String
    var enabled: Bool

    enum CodingKeys: String, CodingKey {
        case id
        case platform
        case label
        case url
        case keyHint = "key_hint"
        case enabled
    }
}

/// One reading of a live session's output stream.
struct LiveHealth: Codable, Sendable, Hashable {
    var at: String
    var bitrateKbps: Double
    var fps: Double
    var droppedFrames: Double
    /// Camera to restyled output.
    var latencyMs: Double

    enum CodingKeys: String, CodingKey {
        case at
        case bitrateKbps = "bitrate_kbps"
        case fps
        case droppedFrames = "dropped_frames"
        case latencyMs = "latency_ms"
    }
}

/// A saved restyle for Live mode: a named prompt to switch to while on air.
struct LiveLook: Codable, Sendable, Hashable {
    var id: String
    var name: String
    var prompt: String
    var artwork: MockArtwork
}

enum LiveSessionState: String, Codable, Sendable, Hashable, CaseIterable {
    case live = "live"
    case ended = "ended"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct LiveSession: Codable, Sendable, Hashable {
    var id: String
    var app: String
    var state: LiveSessionState
    var prompt: String
    var destinationIds: [String]
    var recording: Bool
    var startedAt: String
    /// Set when the session ended and was recorded.
    var recordingMediaId: String?

    enum CodingKeys: String, CodingKey {
        case id
        case app
        case state
        case prompt
        case destinationIds = "destination_ids"
        case recording
        case startedAt = "started_at"
        case recordingMediaId = "recording_media_id"
    }
}

/// Whether the person runs this instance. An app offers the console from this; the server still decides every request.
enum MeRole: String, Codable, Sendable, Hashable, CaseIterable {
    case user = "user"
    case `operator` = "operator"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct Me: Codable, Sendable, Hashable {
    var id: String
    var name: String
    var email: String?
    /// Whether the person runs this instance. An app offers the console from this; the server still decides every request.
    var role: MeRole
    /// What they may do on the team that runs this instance, as it is now. Null for anyone not on the team.
    var teamRole: OperatorRole?
    /// The balance of the account they are working in.
    var balance: CreditBalance
    /// The account they are working in: their own, or a workspace. Everything they see and make is that account's.
    var account: AccountSummary

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case email
        case role
        case teamRole = "team_role"
        case balance
        case account
    }
}

/// What an operator may do in the console. Whether the console opens at all is the session's `operator` role.
enum OperatorRole: String, Codable, Sendable, Hashable, CaseIterable {
    case owner = "owner"
    case member = "member"
    case viewer = "viewer"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

enum MediaItemSource: String, Codable, Sendable, Hashable, CaseIterable {
    case generation = "generation"
    case upload = "upload"
    case recording = "recording"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

enum MediaItemAspect: String, Codable, Sendable, Hashable, CaseIterable {
    case v16x9 = "16:9"
    case v9x16 = "9:16"
    case v1x1 = "1:1"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Something in the user's library: an upload or a generation, with what the product understood about it.
struct MediaItem: Codable, Sendable, Hashable {
    var id: String
    var kind: MediaKind
    var source: MediaItemSource
    var title: String
    /// Automatic description, from a video understanding capability.
    var description: String
    var tags: [String]
    var app: String?
    var prompt: String?
    var aspect: MediaItemAspect
    var durationSeconds: Double?
    var createdAt: String
    /// A still of the media, when there is one. Tiles without one show `artwork`.
    var image: String?
    /// The instance's own address for the file, when it is a video this instance keeps and can play.
    var video: String?
    var artwork: MockArtwork
    /// In a workspace's library, the name of the member who made or added it. Null where there is no workspace.
    var madeBy: String?
    /// Whether the person asking made or added it. Only they can share it or delete it. Absent from an instance of an earlier version.
    var mine: Bool?
    /// Whether everyone in its workspace can see it. Until it is shared, only who made it can. Absent from an instance of an earlier version.
    var shared: Bool?

    enum CodingKeys: String, CodingKey {
        case id
        case kind
        case source
        case title
        case description
        case tags
        case app
        case prompt
        case aspect
        case durationSeconds = "duration_seconds"
        case createdAt = "created_at"
        case image
        case video
        case artwork
        case madeBy = "made_by"
        case mine
        case shared
    }
}

enum MemberUsageRowKind: String, Codable, Sendable, Hashable, CaseIterable {
    case member = "member"
    case formerMember = "former_member"
    case key = "key"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// One line of a workspace's usage by who caused it: a member, someone who has left, or an API key.
struct MemberUsageRow: Codable, Sendable, Hashable {
    var kind: MemberUsageRowKind
    var id: String
    /// The person's name, or the key's label.
    var name: String
    var role: WorkspaceRole?
    var credits: Double
    var jobs: Double
    var lastUsedAt: String?

    enum CodingKeys: String, CodingKey {
        case kind
        case id
        case name
        case role
        case credits
        case jobs
        case lastUsedAt = "last_used_at"
    }
}

/// A memory as the instance writes it, for the device to keep: one plain sentence about the person.
struct MemoryDraft: Codable, Sendable, Hashable {
    var text: String
    /// 1 to 10, and 10 matters most.
    var importance: Double
}

/// What a new account starts with, as the console's Grants page says it on a phone. Choosing it is done on the web.
struct NewAccountsStart: Codable, Sendable, Hashable {
    /// The grant new accounts start from. Null when none is chosen, or the one chosen is no longer on the engine.
    var grantId: String?
    /// One sentence in the console's words, such as "Each new person starts with $5.00 from Launch credits."
    var summary: String
    /// False where the instance is on sample data, so nothing is given out yet.
    var live: Bool

    enum CodingKeys: String, CodingKey {
        case grantId = "grant_id"
        case summary
        case live
    }
}

/// A capability on the network as the operator sees it: what it's called, whether this instance offers it, and who can run it now.
struct OfferedCapability: Codable, Sendable, Hashable {
    var app: String
    /// What it is, as the interface names it: "Text to video".
    var name: String
    /// Whether this instance offers it to its users.
    var enabled: Bool
    /// Multiplier on wholesale cost; null uses the instance default.
    var markup: Double?
    /// Compute operators' runners that advertise it, and how many are ready now.
    var runnerCount: Double
    var readyCount: Double
    /// True when discovery hasn't seen it lately.
    var stale: Bool

    enum CodingKeys: String, CodingKey {
        case app
        case name
        case enabled
        case markup
        case runnerCount = "runner_count"
        case readyCount = "ready_count"
        case stale
    }
}

/// Off, on, or on but Apple or Google has said the phone can no longer be reached.
enum OperatorAlertsState: String, Codable, Sendable, Hashable, CaseIterable {
    case off = "off"
    case on = "on"
    case notReaching = "not_reaching"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Alerts on one operator's phone: whether the instance can send any, which are on, and until when.
struct OperatorAlerts: Codable, Sendable, Hashable {
    /// Whether this instance can send to this phone's platform at all.
    var offered: Bool
    /// Off, on, or on but Apple or Google has said the phone can no longer be reached.
    var state: OperatorAlertsState
    var kinds: [OperatorAlertChoice]
    /// When alerts end unless the phone signs in again. Null while they are off.
    var until: String?
    var lastAlertAt: String?

    enum CodingKeys: String, CodingKey {
        case offered
        case state
        case kinds
        case until
        case lastAlertAt = "last_alert_at"
    }
}

/// One choice on a phone's Alerts page, with the words for its switch.
struct OperatorAlertChoice: Codable, Sendable, Hashable {
    var kind: OperatorAlertKind
    /// "The engine stops being ready".
    var label: String
    var on: Bool
}

/// Something an operator's phone can choose to be told about. The names are the ones Status uses.
enum OperatorAlertKind: String, Codable, Sendable, Hashable, CaseIterable {
    case engineNotReady = "engine_not_ready"
    case jobsFailing = "jobs_failing"
    case jobsWaiting = "jobs_waiting"
    case fundsLow = "funds_low"
    case reportsWaiting = "reports_waiting"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// A value for the phone's key to sign, once, before it expires.
struct OperatorChallenge: Codable, Sendable, Hashable {
    var nonce: String
    var expiresAt: String

    enum CodingKeys: String, CodingKey {
        case nonce
        case expiresAt = "expires_at"
    }
}

/// A new operator device session. The token is shown once; the instance keeps only a keyed hash of it.
struct OperatorDeviceToken: Codable, Sendable, Hashable {
    var token: String
    var device: OperatorDeviceSession
}

enum OperatorDeviceSessionPlatform: String, Codable, Sendable, Hashable, CaseIterable {
    case ios = "ios"
    case android = "android"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// An operator's phone enrolled for the console: its own session, bound to a key in the phone's secure hardware.
struct OperatorDeviceSession: Codable, Sendable, Hashable {
    var id: String
    /// Whose phone it is.
    var userId: String
    var userName: String
    /// The phone's own name, as it reported it.
    var name: String
    var platform: OperatorDeviceSessionPlatform
    var createdAt: String
    var lastUsedAt: String
    /// When the phone last proved a face or fingerprint to open the console.
    var lastUnlockedAt: String?
    /// When the session ends whatever its use, and the operator signs in again.
    var expiresAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case userId = "user_id"
        case userName = "user_name"
        case name
        case platform
        case createdAt = "created_at"
        case lastUsedAt = "last_used_at"
        case lastUnlockedAt = "last_unlocked_at"
        case expiresAt = "expires_at"
    }
}

struct OperatorStatusOperator: Codable, Sendable, Hashable {
    var name: String
    var email: String?
    var roleName: String
    var roleCan: String

    enum CodingKeys: String, CodingKey {
        case name
        case email
        case roleName = "role_name"
        case roleCan = "role_can"
    }
}

struct OperatorStatusToday: Codable, Sendable, Hashable {
    var activeUsers: Double
    var jobs: Double
    var failed: Double
    var revenueUsd: Double
    var wholesaleUsd: Double
    var marginUsd: Double
    var revenueEstimated: Bool

    enum CodingKeys: String, CodingKey {
        case activeUsers = "active_users"
        case jobs
        case failed
        case revenueUsd = "revenue_usd"
        case wholesaleUsd = "wholesale_usd"
        case marginUsd = "margin_usd"
        case revenueEstimated = "revenue_estimated"
    }
}

struct OperatorStatusService: Codable, Sendable, Hashable {
    var engineReady: Bool
    var discoveryFresh: Bool
    var discoveryObservedAt: String?
    var costSyncAt: String?
    var costSyncError: String?
    var runningJobs: Double
    /// Jobs waiting for a runner, and how long the oldest has waited, in seconds.
    var queuedJobs: Double
    var oldestQueuedS: Double?
    var engineVersion: String

    enum CodingKeys: String, CodingKey {
        case engineReady = "engine_ready"
        case discoveryFresh = "discovery_fresh"
        case discoveryObservedAt = "discovery_observed_at"
        case costSyncAt = "cost_sync_at"
        case costSyncError = "cost_sync_error"
        case runningJobs = "running_jobs"
        case queuedJobs = "queued_jobs"
        case oldestQueuedS = "oldest_queued_s"
        case engineVersion = "engine_version"
    }
}

/// Whether anything is wrong, today's figures and the state of the service, in one answer.
struct OperatorStatus: Codable, Sendable, Hashable {
    var checkedAt: String
    /// What the caller may do in the console, so a client shows only the changes their role allows.
    var role: OperatorRole
    /// Who is asking, as the console's account menu names them: the name and email the sign-in provider gave, and their role in the instance's own words. Null for a caller that isn't a person, such as an operator token.
    var `operator`: OperatorStatusOperator?
    /// Empty when everything is running.
    var attention: [OperatorAttention]
    var today: OperatorStatusToday
    var service: OperatorStatusService

    enum CodingKeys: String, CodingKey {
        case checkedAt = "checked_at"
        case role
        case `operator`
        case attention
        case today
        case service
    }
}

enum OperatorAttentionKind: String, Codable, Sendable, Hashable, CaseIterable {
    case engineNotReady = "engine_not_ready"
    case discoveryStale = "discovery_stale"
    case costsNotSynced = "costs_not_synced"
    case jobsFailing = "jobs_failing"
    case jobsWaiting = "jobs_waiting"
    case fundsLow = "funds_low"
    case reportsWaiting = "reports_waiting"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Where to deal with it.
enum OperatorAttentionOpens: String, Codable, Sendable, Hashable, CaseIterable {
    case status = "status"
    case jobs = "jobs"
    case reports = "reports"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Something that needs the operator, as the Status screen lists it.
struct OperatorAttention: Codable, Sendable, Hashable {
    var kind: OperatorAttentionKind
    /// The line to show: "3 reports are waiting".
    var message: String
    var count: Double?
    /// Where to deal with it.
    var opens: OperatorAttentionOpens
}

/// The console is open on this phone until then.
struct OperatorUnlock: Codable, Sendable, Hashable {
    var unlockedUntil: String

    enum CodingKeys: String, CodingKey {
        case unlockedUntil = "unlocked_until"
    }
}

struct OverviewStatsSeries: Codable, Sendable, Hashable {
    var day: String
    var revenueUsd: Double
    var wholesaleUsd: Double

    enum CodingKeys: String, CodingKey {
        case day
        case revenueUsd = "revenue_usd"
        case wholesaleUsd = "wholesale_usd"
    }
}

struct OverviewStats: Codable, Sendable, Hashable {
    var activeUsers: Double
    var jobsToday: Double
    var jobsFailedToday: Double
    /// Credits charged, as money at the instance's rate.
    var revenueUsd: Double
    var wholesaleUsd: Double
    var marginUsd: Double
    var pendingUsd: Double
    /// True while revenue is worked out from wholesale cost at the default markup, rather than reported by the payment provider.
    var revenueEstimated: Bool
    /// Per day, oldest first.
    var series: [OverviewStatsSeries]

    enum CodingKeys: String, CodingKey {
        case activeUsers = "active_users"
        case jobsToday = "jobs_today"
        case jobsFailedToday = "jobs_failed_today"
        case revenueUsd = "revenue_usd"
        case wholesaleUsd = "wholesale_usd"
        case marginUsd = "margin_usd"
        case pendingUsd = "pending_usd"
        case revenueEstimated = "revenue_estimated"
        case series
    }
}

/// What every personal key here is held to. Null for each is no such rule.
struct OwnApiKeysRules: Codable, Sendable, Hashable {
    var maxDays: Double?
    var limitCredits: Double?
    var models: [String]?

    enum CodingKeys: String, CodingKey {
        case maxDays = "max_days"
        case limitCredits = "limit_credits"
        case models
    }
}

/// A person's keys as Studio shows them, with what it takes to change them.
struct OwnApiKeys: Codable, Sendable, Hashable {
    var keys: [ApiKey]
    /// What every personal key here is held to. Null for each is no such rule.
    var rules: OwnApiKeysRules
    /// Until when a key can be made or replaced without confirming who it is again. Null when they have to first.
    var confirmedUntil: String?

    enum CodingKeys: String, CodingKey {
        case keys
        case rules
        case confirmedUntil = "confirmed_until"
    }
}

/// `cancelled` is one ended while it waited, which cost nothing. `uncertain` is one the engine can't say the end of.
enum OwnJobState: String, Codable, Sendable, Hashable, CaseIterable {
    case queued = "queued"
    case running = "running"
    case succeeded = "succeeded"
    case failed = "failed"
    case uncertain = "uncertain"
    case cancelled = "cancelled"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// One of a person's own jobs.
struct OwnJob: Codable, Sendable, Hashable {
    var id: String
    var app: String
    /// `cancelled` is one ended while it waited, which cost nothing. `uncertain` is one the engine can't say the end of.
    var state: OwnJobState
    /// What the network charged, in dollars. Null until it is final, or where it can't be read.
    var costUsd: String?
    var createdAt: String
    var startedAt: String?
    var completedAt: String?

    enum CodingKeys: String, CodingKey {
        case id
        case app
        case state
        case costUsd = "cost_usd"
        case createdAt = "created_at"
        case startedAt = "started_at"
        case completedAt = "completed_at"
    }
}

/// Someone has just confirmed that it is them.
struct PersonConfirmed: Codable, Sendable, Hashable {
    var confirmedUntil: String

    enum CodingKeys: String, CodingKey {
        case confirmedUntil = "confirmed_until"
    }
}

enum PlanInterval: String, Codable, Sendable, Hashable, CaseIterable {
    case month = "month"
    case year = "year"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct Plan: Codable, Sendable, Hashable {
    var id: String
    var name: String
    var description: String
    var price: Money
    var interval: PlanInterval
    var allowance: PlanAllowance
    var features: [String]
    /// Multiplier on wholesale cost for subscribers; null uses the instance default.
    var markup: Double?
    var active: Bool
}

enum PlanAllowancePeriod: String, Codable, Sendable, Hashable, CaseIterable {
    case month = "month"
    case year = "year"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct PlanAllowance: Codable, Sendable, Hashable {
    /// Credits included each period.
    var credits: Double
    var period: PlanAllowancePeriod
    /// Months unused credits carry forward; 0 means they expire.
    var rolloverMonths: Double

    enum CodingKeys: String, CodingKey {
        case credits
        case period
        case rolloverMonths = "rollover_months"
    }
}

struct PlanAndCreditsTopUp: Codable, Sendable, Hashable {
    var min: Money
    var max: Money
    var creditsPerUsd: Double

    enum CodingKeys: String, CodingKey {
        case min
        case max
        case creditsPerUsd = "credits_per_usd"
    }
}

struct PlanAndCreditsByCard: Codable, Sendable, Hashable {
    var test: Bool
}

struct PlanAndCreditsProvider: Codable, Sendable, Hashable {
    var id: String
    var name: String
    var features: ProviderFeatures
}

/// The signed-in user's plan, what they could change to, and what the provider supports.
struct PlanAndCredits: Codable, Sendable, Hashable {
    var plan: Plan?
    var plans: [Plan]
    var packs: [CreditPack]
    /// Top-ups of the user's own amount, or null when the provider can't take them or the operator turned them off.
    var topUp: PlanAndCreditsTopUp?
    /// Set where credits are paid for by card on Stripe's page, with `startPurchase`. `test` is Stripe's test mode, where nobody is charged.
    var byCard: PlanAndCreditsByCard?
    var provider: PlanAndCreditsProvider

    enum CodingKeys: String, CodingKey {
        case plan
        case plans
        case packs
        case topUp = "top_up"
        case byCard = "by_card"
        case provider
    }
}

/// A one-off top-up the provider sells at a fixed price. Buying one adds to the user's allocation.
struct CreditPack: Codable, Sendable, Hashable {
    var id: String
    var credits: Double
    var price: Money
    /// Shown first and marked to users. At most one pack is.
    var popular: Bool
    /// Offered to users. Packs are withdrawn rather than deleted, so past purchases still name them.
    var active: Bool
}

/// What the connected provider can do, so the UI can say so instead of failing.
struct ProviderFeatures: Codable, Sendable, Hashable {
    var users: Bool
    var grants: Bool
    /// More than one grant can exist, and this instance can make them.
    var createGrants: Bool
    /// This instance can add funding to a grant with the credentials it holds.
    var fundGrants: Bool
    /// The clearinghouse takes a card for what it adds, so nobody here needs ETH. Left out by an instance older than card payments.
    var fundByCard: Bool?
    var plans: Bool
    var allowances: Bool
    var creditPacks: Bool
    /// Top-ups of an amount the user chooses.
    var customTopUp: Bool
    var invoices: Bool
    var oidc: Bool
    /// Shared accounts with members and roles.
    var workspaces: Bool
    /// Customers made by an owner's backend.
    var customers: Bool

    enum CodingKeys: String, CodingKey {
        case users
        case grants
        case createGrants = "create_grants"
        case fundGrants = "fund_grants"
        case fundByCard = "fund_by_card"
        case plans
        case allowances
        case creditPacks = "credit_packs"
        case customTopUp = "custom_top_up"
        case invoices
        case oidc
        case workspaces
        case customers
    }
}

enum PreferencesDefaultAspect: String, Codable, Sendable, Hashable, CaseIterable {
    case v16x9 = "16:9"
    case v9x16 = "9:16"
    case v1x1 = "1:1"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct Preferences: Codable, Sendable, Hashable {
    /// Confirmed to be 18 or over. Required before adult content can be switched on.
    var ageConfirmed: Bool
    var adultContent: Bool
    var confirmBeforeSpending: Bool
    var enterSends: Bool
    var defaultAspect: PreferencesDefaultAspect
    var defaultDuration: Double
    /// Whether the agent is told what the person's device remembers. The memories themselves stay on each device.
    var memory: Bool
    /// Whether new memories are written as the person talks. Off leaves what is kept in use.
    var makeMemories: Bool
}

/// How this instance treats what people make, in plain words.
struct PrivacyDescription: Codable, Sendable, Hashable {
    /// Whether the instance keeps prompts and outputs on its servers.
    var retainsChats: Bool
    var tiers: [PrivacyTier]
    /// Where to read the code that does what the tiers say. Absent from an instance of an earlier version.
    var source: String?

    enum CodingKeys: String, CodingKey {
        case retainsChats = "retains_chats"
        case tiers
        case source
    }
}

/// Who can see a job, per way of running the instance. The same words on every surface.
struct PrivacyTier: Codable, Sendable, Hashable {
    var name: String
    /// Set when the tier isn't plainly available, such as "Planned, not available".
    var status: String?
    var summary: String
    var instanceSees: String
    var computeSees: String

    enum CodingKeys: String, CodingKey {
        case name
        case status
        case summary
        case instanceSees = "instance_sees"
        case computeSees = "compute_sees"
    }
}

struct PromptStarter: Codable, Sendable, Hashable {
    var id: String
    var label: String
    var app: String
    var examples: [String]
}

/// Where to pay for a purchase of credits: a page of Stripe's.
struct PurchasePage: Codable, Sendable, Hashable {
    var id: String
    var url: String
}

/// What one result of a draft would cost.
struct Quote: Codable, Sendable, Hashable {
    var credits: Double
    /// The price is an estimate: the capability is charged by the time it takes.
    var approximate: Bool
    /// Whether the account's balance covers it now.
    var affordable: Bool
    /// What the person may still spend in this workspace this month, where they have a limit. `affordable` has it in.
    var limitLeft: Double?

    enum CodingKeys: String, CodingKey {
        case credits
        case approximate
        case affordable
        case limitLeft = "limit_left"
    }
}

/// Where a phone can read a reported file, for a few minutes.
struct ReportedFile: Codable, Sendable, Hashable {
    var address: String
}

/// Open until the operator acts: dismissed leaves the result where it is; removed deletes it. A reply is only ever dismissed, since it is kept by whoever got it.
enum ReportedResultState: String, Codable, Sendable, Hashable, CaseIterable {
    case open = "open"
    case dismissed = "dismissed"
    case removed = "removed"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// The same report as the operator reviews it. A result is private to whoever made it, so the operator can open it only while its report is open, and only with a role that decides reports.
struct ReportedResult: Codable, Sendable, Hashable {
    var id: String
    /// What was made.
    var kind: ReportedKind
    /// What made it. Null for a reply.
    var app: String?
    var reason: ReportReason
    /// What the person added in their own words.
    var note: String?
    var createdAt: String
    /// Open until the operator acts: dismissed leaves the result where it is; removed deletes it. A reply is only ever dismissed, since it is kept by whoever got it.
    var state: ReportedResultState
    /// For a report an app sent with an API key: that app's own id for whichever of its users reported it.
    var endUser: String?
    /// Whether it can be opened now. False once the report is decided, or its owner has deleted it.
    var there: Bool
    /// The words it was made from, or the message a reply answers, while it can be opened.
    var prompt: String?
    /// The words of a reply, while it can be read.
    var reply: String?
    /// Where the picture is, or a still of a video that has no file here, for a browser signed in to the console.
    var image: String?
    /// Where the video is, for a browser signed in to the console.
    var video: String?
    /// Where the sound is, for a browser signed in to the console.
    var audio: String?
    /// The API key an app sent it with, and whose key it is. Null when a person reported it themselves, who is never named.
    var sentWith: ReportKey?

    enum CodingKeys: String, CodingKey {
        case id
        case kind
        case app
        case reason
        case note
        case createdAt = "created_at"
        case state
        case endUser = "end_user"
        case there
        case prompt
        case reply
        case image
        case video
        case audio
        case sentWith = "sent_with"
    }
}

/// What a report of something made here is about: a file in the library, or the agent's reply in a chat.
enum ReportedKind: String, Codable, Sendable, Hashable, CaseIterable {
    case video = "video"
    case image = "image"
    case audio = "audio"
    case reply = "reply"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// The API key a report came with.
struct ReportKey: Codable, Sendable, Hashable {
    /// What the key is called.
    var name: String
    /// Whose key it is, by id. Null for a shared key, which is no one person's.
    var accountId: String?
    /// Their name, where sign-in has one.
    var accountName: String?

    enum CodingKeys: String, CodingKey {
        case name
        case accountId = "account_id"
        case accountName = "account_name"
    }
}

/// Open until the operator acts: dismissed leaves the result where it is; removed deletes it. A reply is only ever dismissed, since it is kept by whoever got it.
enum ResultReportState: String, Codable, Sendable, Hashable, CaseIterable {
    case open = "open"
    case dismissed = "dismissed"
    case removed = "removed"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// A report of something made here, as whoever sent it is answered. Who reported it is kept, never shown.
struct ResultReport: Codable, Sendable, Hashable {
    var id: String
    /// What was made.
    var kind: ReportedKind
    /// What made it. Null for a reply.
    var app: String?
    var reason: ReportReason
    /// What the person added in their own words.
    var note: String?
    var createdAt: String
    /// Open until the operator acts: dismissed leaves the result where it is; removed deletes it. A reply is only ever dismissed, since it is kept by whoever got it.
    var state: ResultReportState
    /// For a report an app sent with an API key: that app's own id for whichever of its users reported it.
    var endUser: String?

    enum CodingKeys: String, CodingKey {
        case id
        case kind
        case app
        case reason
        case note
        case createdAt = "created_at"
        case state
        case endUser = "end_user"
    }
}

/// What a run or a job cost, as far as is known.
struct RunCost: Codable, Sendable, Hashable {
    var creditsCharged: Double
    /// Whether `credits_charged` is what it finally cost. False until the engine has settled it.
    var creditsFinal: Bool

    enum CodingKeys: String, CodingKey {
        case creditsCharged = "credits_charged"
        case creditsFinal = "credits_final"
    }
}

enum ShowcaseItemAspect: String, Codable, Sendable, Hashable, CaseIterable {
    case v16x9 = "16:9"
    case v9x16 = "9:16"
    case v1x1 = "1:1"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// An example in the instance's gallery. Instance content; no engine endpoint.
struct ShowcaseItem: Codable, Sendable, Hashable {
    var id: String
    var kind: MediaKind
    var app: String
    var title: String
    var prompt: String
    var aspect: ShowcaseItemAspect
    var durationSeconds: Double?
    /// A still of the result, when there is one. Tiles without one show `artwork`.
    var image: String?
    var artwork: MockArtwork

    enum CodingKeys: String, CodingKey {
        case id
        case kind
        case app
        case title
        case prompt
        case aspect
        case durationSeconds = "duration_seconds"
        case image
        case artwork
    }
}

enum StudioMediumAspects: String, Codable, Sendable, Hashable, CaseIterable {
    case v16x9 = "16:9"
    case v9x16 = "9:16"
    case v1x1 = "1:1"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

enum StudioMediumResolutions: String, Codable, Sendable, Hashable, CaseIterable {
    case v720p = "720p"
    case v1080p = "1080p"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct StudioMediumEmpty: Codable, Sendable, Hashable {
    var title: String
    var body: String
}

/// A studio medium as the interface shows it: its modes, its settings and what its empty stage says.
struct StudioMedium: Codable, Sendable, Hashable {
    var kind: MediaKind
    var label: String
    var aspects: [StudioMediumAspects]?
    var resolutions: [StudioMediumResolutions]?
    var promptLimit: Double
    /// How many results one Generate can make at once.
    var maxVariants: Double
    var modes: [StudioMode]
    var empty: StudioMediumEmpty

    enum CodingKeys: String, CodingKey {
        case kind
        case label
        case aspects
        case resolutions
        case promptLimit = "prompt_limit"
        case maxVariants = "max_variants"
        case modes
        case empty
    }
}

/// One way of working in a studio medium, resolved against what the network offers right now.
struct StudioMode: Codable, Sendable, Hashable {
    var value: String
    var label: String
    var placeholder: String
    /// The placeholder for clients that can't add this mode's inputs yet.
    var wordsPlaceholder: String
    /// The capability a draft in this mode runs: one on offer, or the usual one when none is.
    var app: String
    /// Some compute operator offers it right now; without one, Generate stays off.
    var available: Bool
    var durations: [Double]?
    /// The inputs the mode takes beside the words. Empty when nothing on offer can take one.
    var inputs: [StudioSlot]
    /// The capability a draft runs once it has an input, when that isn't `app`. Null otherwise.
    var inputApp: String?
    /// Everything on offer that this mode can run. `app` is the first that needs no input.
    var models: [StudioModeModel]
    /// The mode only makes sense with an input (a source to edit, references to follow).
    var needsInput: Bool

    enum CodingKeys: String, CodingKey {
        case value
        case label
        case placeholder
        case wordsPlaceholder = "words_placeholder"
        case app
        case available
        case durations
        case inputs
        case inputApp = "input_app"
        case models
        case needsInput = "needs_input"
    }
}

enum StudioSlotAccepts: String, Codable, Sendable, Hashable, CaseIterable {
    case image = "image"
    case video = "video"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// One place in a studio mode for an input: what it is for and what it takes.
struct StudioSlot: Codable, Sendable, Hashable {
    var role: GenerationInputRole
    var label: String
    var accepts: [StudioSlotAccepts]
    /// Generate stays off until this one is filled.
    var required: Bool
}

struct StudioModeModelClipSeconds: Codable, Sendable, Hashable {
    var min: Double
    var max: Double
}

/// One model a studio mode can run: what it does, what it is given, and for one that changes a video, how long that may be.
struct StudioModeModel: Codable, Sendable, Hashable {
    var app: String
    var name: String
    var description: String
    var inputs: [StudioSlot]
    /// The shortest and longest video it changes. What it makes is as long as that video. Null for one that doesn't change a video, or doesn't say.
    var clipSeconds: StudioModeModelClipSeconds?

    enum CodingKeys: String, CodingKey {
        case app
        case name
        case description
        case inputs
        case clipSeconds = "clip_seconds"
    }
}

/// Leave to send one file: where to send its bytes, how, and until when.
struct UploadTicket: Codable, Sendable, Hashable {
    var id: String
    /// Where to send the file. The address is its own permission: send no sign-in with it. It is on the instance's storage service, or starts with "/" when the instance itself takes the file.
    var url: String
    var method: String
    /// Headers to send with the file, exactly as given.
    var headers: [String: String]
    var maxBytes: Double
    /// Until when the address is good. Ask again after that.
    var expiresAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case url
        case method
        case headers
        case maxBytes = "max_bytes"
        case expiresAt = "expires_at"
    }
}

/// What a user has spent: totals by capability, and their recent jobs.
struct Usage: Codable, Sendable, Hashable {
    var summary: UsageSummary
    var entries: [UsageEntry]
}

struct UsageSummaryByApp: Codable, Sendable, Hashable {
    var app: String
    var credits: Double
    var jobs: Double
}

struct UsageSummary: Codable, Sendable, Hashable {
    var credits: Double
    var wholesale: Money
    var jobs: Double
    var byApp: [UsageSummaryByApp]

    enum CodingKeys: String, CodingKey {
        case credits
        case wholesale
        case jobs
        case byApp = "by_app"
    }
}

enum UsageEntryStatus: String, Codable, Sendable, Hashable, CaseIterable {
    case delivered = "delivered"
    case failedAfterPayment = "failed_after_payment"
    case pending = "pending"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct UsageEntry: Codable, Sendable, Hashable {
    var id: String
    /// The account that was charged: a person, or a workspace.
    var userId: String
    /// The person who ran it. On a personal account that is the account's own id; null when an API key ran it.
    var memberId: String?
    /// The API key that ran it, or null when a person did.
    var keyId: String?
    var app: String
    /// What the network charged.
    var wholesale: Money
    /// What the user was charged, in credits.
    var credits: Double
    var status: UsageEntryStatus
    var createdAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case userId = "user_id"
        case memberId = "member_id"
        case keyId = "key_id"
        case app
        case wholesale
        case credits
        case status
        case createdAt = "created_at"
    }
}

/// Paused by the operator: nobody can spend from it. Its members' own accounts are untouched.
enum WorkspaceStatus: String, Codable, Sendable, Hashable, CaseIterable {
    case active = "active"
    case paused = "paused"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// Whose money it spends: the instance's own, for the company's workspaces, or its customer's. Absent from an instance of an earlier version.
enum WorkspacePaidBy: String, Codable, Sendable, Hashable, CaseIterable {
    case instance = "instance"
    case customer = "customer"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

/// What everyone works in, and what pays: one person's, a team's, or the company's that runs the instance. Its id is an account id: it has an allocation, a plan and usage exactly as a person's id does, so `budgets`, `plans` and `usage` take it unchanged.
struct Workspace: Codable, Sendable, Hashable {
    var id: String
    var name: String
    /// Paused by the operator: nobody can spend from it. Its members' own accounts are untouched.
    var status: WorkspaceStatus
    var ownerId: String
    /// Whose money it spends: the instance's own, for the company's workspaces, or its customer's. Absent from an instance of an earlier version.
    var paidBy: WorkspacePaidBy?
    var memberCount: Double
    var createdAt: String

    enum CodingKeys: String, CodingKey {
        case id
        case name
        case status
        case ownerId = "owner_id"
        case paidBy = "paid_by"
        case memberCount = "member_count"
        case createdAt = "created_at"
    }
}

/// The workspace the person is working in, as their role lets them see it.
struct WorkspaceDetail: Codable, Sendable, Hashable {
    var workspace: Workspace
    var role: WorkspaceRole
    /// The reader's own user id, so a screen can mark "you".
    var viewerId: String
    var members: [WorkspaceMemberRow]
    /// Invitations waiting for an answer. Empty for someone who can't manage members.
    var invitations: [WorkspaceInvitation]

    enum CodingKeys: String, CodingKey {
        case workspace
        case role
        case viewerId = "viewer_id"
        case members
        case invitations
    }
}

/// A member with what they used. The figures are null for other people when the reader may see only their own.
struct WorkspaceMemberRow: Codable, Sendable, Hashable {
    var workspaceId: String
    var userId: String
    var name: String
    var email: String?
    var role: WorkspaceRole
    var joinedAt: String
    var credits: Double?
    var jobs: Double?
    var lastUsedAt: String?
    /// The most they may spend in a calendar month, and what they have spent of it, in credits. Null: no limit, or someone else's that the reader isn't told of.
    var limit: MemberLimit?

    enum CodingKeys: String, CodingKey {
        case workspaceId = "workspace_id"
        case userId = "user_id"
        case name
        case email
        case role
        case joinedAt = "joined_at"
        case credits
        case jobs
        case lastUsedAt = "last_used_at"
        case limit
    }
}

/// Someone's limit for a calendar month, and what they have spent of it since the month began. Both in credits.
struct MemberLimit: Codable, Sendable, Hashable {
    var credits: Double
    var spent: Double
}

/// The role the person joins with. Ownership is transferred, never invited.
enum WorkspaceInvitationRole: String, Codable, Sendable, Hashable, CaseIterable {
    case admin = "admin"
    case member = "member"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

enum WorkspaceInvitationStatus: String, Codable, Sendable, Hashable, CaseIterable {
    case pending = "pending"
    case accepted = "accepted"
    case declined = "declined"
    case revoked = "revoked"
    case expired = "expired"
    /// A value this build doesn't know, from a newer instance.
    case unknown = "\u{0}unknown"

    init(from decoder: Decoder) throws {
        self = Self(rawValue: try decoder.singleValueContainer().decode(String.self)) ?? .unknown
    }
}

struct WorkspaceInvitation: Codable, Sendable, Hashable {
    var id: String
    var workspaceId: String
    var workspaceName: String
    /// Whose invitation it is. With one, only an account with that address can answer it; without, whoever has the link.
    var email: String?
    /// The role the person joins with. Ownership is transferred, never invited.
    var role: WorkspaceInvitationRole
    /// The inviting member's id and name.
    var invitedBy: String
    var invitedByName: String
    /// What the invitation link carries. Whoever holds it can answer the invitation.
    var token: String
    var createdAt: String
    var expiresAt: String
    var status: WorkspaceInvitationStatus

    enum CodingKeys: String, CodingKey {
        case id
        case workspaceId = "workspace_id"
        case workspaceName = "workspace_name"
        case email
        case role
        case invitedBy = "invited_by"
        case invitedByName = "invited_by_name"
        case token
        case createdAt = "created_at"
        case expiresAt = "expires_at"
        case status
    }
}

struct WorkspaceMember: Codable, Sendable, Hashable {
    var workspaceId: String
    var userId: String
    var name: String
    var email: String?
    var role: WorkspaceRole
    var joinedAt: String

    enum CodingKeys: String, CodingKey {
        case workspaceId = "workspace_id"
        case userId = "user_id"
        case name
        case email
        case role
        case joinedAt = "joined_at"
    }
}
