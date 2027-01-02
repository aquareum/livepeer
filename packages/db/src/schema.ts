import { sql } from "drizzle-orm";
import { bigint, boolean, doublePrecision, index, integer, jsonb, numeric, pgTable, primaryKey, text, timestamp, uniqueIndex } from "drizzle-orm/pg-core";

/**
 * The instance's tables, as Drizzle definitions. This file is the source of the row types and of every
 * migration: change it, then run `pnpm db:generate` and commit the SQL it writes.
 *
 * No table points at a user. `user_id` and `workspace_id` are the provider's opaque ids, and the provider
 * holds the names, emails and membership behind them. Where a name or an email has to be kept because the
 * provider can't yet be asked for it, it is in an `_sealed` column: encrypted with SESSION_SECRET, never in
 * the clear. Every `_hash` column is an HMAC keyed with the same secret, so a copy of the database signs
 * nobody in.
 */

const time = (name: string) => timestamp(name, { withTimezone: true, mode: "date" });

/** A user's phone, signed in to the app. */
export const deviceSessions = pgTable(
  "device_sessions",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    userId: text("user_id").notNull(),
    role: text("role", { enum: ["user", "operator"] }).notNull(),
    deviceName: text("device_name").notNull(),
    platform: text("platform", { enum: ["ios", "android"] }).notNull(),
    builderKeySealed: text("builder_key_sealed"),
    /** The person's name and email as the provider gave them at sign-in. */
    identitySealed: text("identity_sealed").notNull(),
    workspaceId: text("workspace_id"),
    createdAt: time("created_at").notNull(),
    lastUsedAt: time("last_used_at").notNull(),
  },
  (table) => [uniqueIndex("device_sessions_token_hash").on(table.tokenHash), index("device_sessions_user_id").on(table.userId)],
);

/**
 * A browser, signed in on the web. The cookie holds a token and nothing else: who it is, what they may do and
 * their engine key are here, so a session can be ended from the server.
 */
export const browserSessions = pgTable(
  "browser_sessions",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    userId: text("user_id").notNull(),
    /** What the browser calls itself, as "Chrome on macOS", so its person can tell their sessions apart. */
    label: text("label").notNull().default("A browser"),
    role: text("role", { enum: ["user", "operator"] }).notNull(),
    /** On whose word they are an operator. Null for a user. */
    operatorSource: text("operator_source", { enum: ["claim", "grant"] }),
    builderKeySealed: text("builder_key_sealed"),
    /** The person's name and email as the provider gave them at sign-in. */
    identitySealed: text("identity_sealed").notNull(),
    workspaceId: text("workspace_id"),
    /** When the provider says they actually signed in. Null when it didn't say. */
    authenticatedAt: time("authenticated_at"),
    /** When the person last confirmed it was them with a passkey, inside this session. It is not a sign-in. */
    confirmedAt: time("confirmed_at"),
    createdAt: time("created_at").notNull(),
    lastUsedAt: time("last_used_at").notNull(),
  },
  (table) => [uniqueIndex("browser_sessions_token_hash").on(table.tokenHash), index("browser_sessions_user_id").on(table.userId), index("browser_sessions_last_used_at").on(table.lastUsedAt)],
);

/**
 * Apps an owner runs beside the instance and trusts (`docs/agents.md`, "Apps an owner trusts"). An app is known by where its
 * people are sent back to, since that is the one thing about it that nothing else can claim.
 */
export const trustedApps = pgTable("trusted_apps", {
  id: text("id").primaryKey(),
  /** The owner's name for it, which the sign-in page and Connect say. */
  name: text("name").notNull(),
  /** Compared character for character. */
  redirectUri: text("redirect_uri").notNull().unique(),
  createdAt: time("created_at").notNull(),
});

/**
 * An agent someone connected over MCP by signing in (`docs/agents.md`). It begins as an approval with a code the
 * agent has minutes to redeem, and from then on holds a refresh token. Codes and tokens are here as keyed hashes
 * only, and an access token not at all: it names this row, so deleting the row ends it.
 */
export const agentConnections = pgTable(
  "agent_connections",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** Which registration of the agent this is, as a hash of the id it was given. */
    clientHash: text("client_hash").notNull(),
    /** What the agent calls itself. Its own word, not checked. */
    name: text("name").notNull(),
    redirectUri: text("redirect_uri").notNull(),
    codeHash: text("code_hash"),
    codeChallenge: text("code_challenge"),
    codeExpiresAt: time("code_expires_at"),
    /** Null until the code is redeemed, which is when the agent is connected. */
    refreshHash: text("refresh_hash"),
    /** The refresh token before this one, so that using it again can be noticed. */
    previousHash: text("previous_hash"),
    rotatedAt: time("rotated_at"),
    createdAt: time("created_at").notNull(),
    lastUsedAt: time("last_used_at").notNull(),
    /** Set while the person is suspended. */
    heldAt: time("held_at"),
    /** The most it may spend in a calendar month (UTC), in credits. Null: as much as its person's balance. */
    limitCredits: integer("limit_credits"),
    /** The most it may spend in a day (UTC), in credits. Null: no limit but the month's. */
    dailyLimitCredits: integer("daily_limit_credits"),
    /** What its tokens open: the MCP server, for an agent, or the REST API, for an app. Never both. */
    audience: text("audience").$type<"mcp" | "api">().notNull().default("mcp"),
    /** The app an owner trusts that this was approved as. No longer trusting it ends the connection. */
    trustedAppId: text("trusted_app_id").references(() => trustedApps.id, { onDelete: "cascade" }),
    /** The person's name and email as they were when they signed in, for a trusted app to read. Null for any other. */
    identitySealed: text("identity_sealed"),
    /** The browser a person signed in to a trusted app from. Signing out of one signs them out of the other. Null for any other. */
    browserSessionId: text("browser_session_id").references(() => browserSessions.id, { onDelete: "cascade" }),
    /** The workspace a trusted app is working in. Null for the person's own account. */
    workspaceId: text("workspace_id"),
  },
  (table) => [
    uniqueIndex("agent_connections_code_hash").on(table.codeHash),
    uniqueIndex("agent_connections_refresh_hash").on(table.refreshHash),
    index("agent_connections_previous_hash").on(table.previousHash),
    index("agent_connections_user_id").on(table.userId),
    index("agent_connections_last_used_at").on(table.lastUsedAt),
    index("agent_connections_trusted_app_id").on(table.trustedAppId),
    index("agent_connections_browser_session_id").on(table.browserSessionId),
  ],
);

/**
 * What each thing an agent started counts for against its spending limit, in credits. It is not a balance: what a
 * person has and what a job cost are the payment provider's. A row goes with its connection.
 */
export const agentSpending = pgTable(
  "agent_spending",
  {
    holderId: text("agent_id").notNull().references(() => agentConnections.id, { onDelete: "cascade" }),
    /** The `operation_ref` it was started under, so asking again counts once. */
    ref: text("ref").notNull(),
    /** Null until it has started. */
    generationId: text("generation_id"),
    /** The quoted price, and what it took once that is known. Part of a credit where the owner pays. */
    credits: numeric("credits", { precision: 14, scale: 4, mode: "number" }).notNull(),
    createdAt: time("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.holderId, table.ref] }), index("agent_spending_agent_created").on(table.holderId, table.createdAt)],
);

/**
 * A change an operator asked for in the console when their sign-in was too old for it, kept while they
 * confirm at the identity provider (`docs/sign-in-keycloak.md`, "Asking again at the moment of a change").
 * One per browser session, and gone within minutes whether or not it is carried out.
 */
export const pausedChanges = pgTable(
  "paused_changes",
  {
    /** The browser session that asked. A new sign-in by the same person moves it to the new session. */
    sessionId: text("session_id").primaryKey(),
    userId: text("user_id").notNull(),
    /** Which change, by its name in the console's list of changes. */
    name: text("name").notNull(),
    /** What it was asked with and the page it was asked from, sealed with SESSION_SECRET. */
    askedSealed: text("asked_sealed").notNull(),
    /** `waiting` for the person to confirm, `confirmed` once they have, or why it will not be carried out. */
    state: text("state", { enum: ["waiting", "confirmed", "cancelled", "late"] }).notNull(),
    createdAt: time("created_at").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (table) => [index("paused_changes_expires_at").on(table.expiresAt)],
);

/**
 * A passkey an operator confirms a change with (`docs/confirm-in-place.md`). It signs nobody in: it is asked for
 * only inside a session that already stands. Only the public half is here, so a copy of the table confirms nothing.
 */
export const passkeys = pgTable(
  "passkeys",
  {
    /** The credential's own id, as the device gave it. */
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** The address it was made at. It works at no other. */
    rpId: text("rp_id").notNull(),
    /** Base64url of the COSE key. */
    publicKey: text("public_key").notNull(),
    /** How often the device says it was used, for the devices that count. */
    counter: bigint("counter", { mode: "number" }).notNull(),
    transports: jsonb("transports").$type<string[]>().notNull(),
    /** The browser it was made in, as "Safari on iPhone". */
    label: text("label").notNull(),
    createdAt: time("created_at").notNull(),
    lastUsedAt: time("last_used_at"),
  },
  (table) => [index("passkeys_user_id").on(table.userId)],
);

/** What a device is asked to sign, once, to set up a passkey or to confirm a change. One of each for a browser session. */
export const passkeyChallenges = pgTable(
  "passkey_challenges",
  {
    sessionId: text("session_id").notNull().references(() => browserSessions.id, { onDelete: "cascade" }),
    purpose: text("purpose", { enum: ["setup", "confirm", "try"] }).notNull(),
    challenge: text("challenge").notNull(),
    /** The paused change it confirms, by when that was asked. Null for a set-up. */
    changeAskedAt: time("change_asked_at"),
    expiresAt: time("expires_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.sessionId, table.purpose] })],
);

/** A finished sign-in waiting for its app to collect it. */
export const deviceSignInCodes = pgTable(
  "device_sign_in_codes",
  {
    codeHash: text("code_hash").primaryKey(),
    challenge: text("challenge").notNull(),
    platform: text("platform", { enum: ["ios", "android"] }).notNull(),
    userId: text("user_id").notNull(),
    role: text("role", { enum: ["user", "operator"] }).notNull(),
    builderKeySealed: text("builder_key_sealed"),
    identitySealed: text("identity_sealed").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (table) => [index("device_sign_in_codes_expires_at").on(table.expiresAt)],
);

/** An operator's phone, enrolled for the console. Kept apart from users' sessions: neither can stand in for the other. */
export const operatorDeviceSessions = pgTable(
  "operator_device_sessions",
  {
    id: text("id").primaryKey(),
    tokenHash: text("token_hash").notNull(),
    userId: text("user_id").notNull(),
    identitySealed: text("identity_sealed").notNull(),
    deviceName: text("device_name").notNull(),
    platform: text("platform", { enum: ["ios", "android"] }).notNull(),
    publicKey: text("public_key").notNull(),
    createdAt: time("created_at").notNull(),
    lastUsedAt: time("last_used_at").notNull(),
    lastUnlockedAt: time("last_unlocked_at"),
    /** Null while locked. */
    unlockedUntil: time("unlocked_until"),
    failedProofs: integer("failed_proofs").notNull().default(0),
    /** The minute the request count below belongs to, as minutes since 1970. */
    windowStart: bigint("window_start", { mode: "number" }).notNull().default(0),
    windowCount: integer("window_count").notNull().default(0),
  },
  (table) => [uniqueIndex("operator_device_sessions_token_hash").on(table.tokenHash), index("operator_device_sessions_user_id").on(table.userId)],
);

export const operatorSignInCodes = pgTable(
  "operator_sign_in_codes",
  {
    codeHash: text("code_hash").primaryKey(),
    challenge: text("challenge").notNull(),
    platform: text("platform", { enum: ["ios", "android"] }).notNull(),
    userId: text("user_id").notNull(),
    identitySealed: text("identity_sealed").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (table) => [index("operator_sign_in_codes_expires_at").on(table.expiresAt)],
);

/** A nonce a phone was given to sign. It goes with its session. */
export const operatorChallenges = pgTable(
  "operator_challenges",
  {
    nonceHash: text("nonce_hash").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => operatorDeviceSessions.id, { onDelete: "cascade" }),
    operation: text("operation"),
    inputHash: text("input_hash"),
    expiresAt: time("expires_at").notNull(),
  },
  (table) => [index("operator_challenges_session_id").on(table.sessionId), index("operator_challenges_expires_at").on(table.expiresAt)],
);

/** Alerts on one operator's phone. A row ends with its session, however that ends, and a push token is on one phone only. */
export const operatorPushTokens = pgTable(
  "operator_push_tokens",
  {
    sessionId: text("session_id")
      .primaryKey()
      .references(() => operatorDeviceSessions.id, { onDelete: "cascade" }),
    kinds: text("kinds").array().notNull(),
    /** Sealed, not hashed: the instance has to send to it. Null once Apple or Google has said it is dead. */
    pushSealed: text("push_sealed"),
    pushHash: text("push_hash").notNull(),
    environment: text("environment", { enum: ["production", "development"] }).notNull(),
    setAt: time("set_at").notNull(),
    lastAlertAt: time("last_alert_at"),
    warnedAt: time("warned_at"),
  },
  (table) => [uniqueIndex("operator_push_tokens_push_hash").on(table.pushHash)],
);

/**
 * An operator closed the notice that a phone was added. One row per operator and phone, so the notice stays
 * for every operator who hasn't closed it. A row ends with its session, however that ends.
 */
export const operatorPhoneNoticeDismissals = pgTable(
  "operator_phone_notice_dismissals",
  {
    userId: text("user_id").notNull(),
    sessionId: text("session_id")
      .notNull()
      .references(() => operatorDeviceSessions.id, { onDelete: "cascade" }),
    dismissedAt: time("dismissed_at").notNull(),
    /** When that operator next opened System, where the phone is listed. Null until then: System carries a dot. */
    seenAt: time("seen_at"),
  },
  (table) => [primaryKey({ columns: [table.userId, table.sessionId] }), index("operator_phone_notice_dismissals_session_id").on(table.sessionId)],
);

/** What operators' phones did and were refused. Never a token, a key or a request body. */
export const operatorAudit = pgTable(
  "operator_audit",
  {
    id: text("id").primaryKey(),
    /** The order entries were written in, which two entries in the same millisecond would not otherwise have. */
    seq: bigint("seq", { mode: "number" }).notNull().generatedAlwaysAsIdentity(),
    at: time("at").notNull(),
    event: text("event", { enum: ["sign_in", "sign_out", "unlock", "change", "refused", "revoked", "alert"] }).notNull(),
    userId: text("user_id").notNull(),
    /** The operator's name as it was when the entry was written. */
    actorSealed: text("actor_sealed").notNull(),
    deviceId: text("device_id"),
    deviceName: text("device_name"),
    operation: text("operation"),
    target: text("target"),
    detail: text("detail"),
  },
  (table) => [uniqueIndex("operator_audit_seq").on(table.seq), index("operator_audit_device_at").on(table.deviceId, table.at)],
);

/**
 * The people who run this instance, with what each may do. A `grant` row is what makes its person an
 * operator. A `claim` row only records that someone whose identity provider calls them an operator has
 * signed in, so the team list can show them: it grants nothing, and goes when they next sign in without it.
 */
export const operators = pgTable("operators", {
  userId: text("user_id").primaryKey(),
  role: text("role", { enum: ["owner", "member", "viewer"] }).notNull(),
  source: text("source", { enum: ["grant", "claim"] }).notNull(),
  /** The person's name and email as the provider gave them at their last sign-in. */
  identitySealed: text("identity_sealed").notNull(),
  /** The owner who invited or added them. Null for the first owner (a link from setup) and for a claim. */
  grantedBy: text("granted_by"),
  invitationId: text("invitation_id"),
  createdAt: time("created_at").notNull(),
  /** The alerts they chose to be emailed. Null until they choose, which is what their role is told by default. */
  emailAlerts: text("email_alerts").array(),
  /** What became of the last email to them: when, and what went wrong if anything did. No address and no words of it. */
  emailedAt: time("emailed_at"),
  emailProblem: text("email_problem"),
  /** When they last asked for a test, so one can't be asked for over and over. */
  emailTestedAt: time("email_tested_at"),
});

/**
 * An invitation to the team: a link that works once. Only the HMAC of its token is kept, and no address. A
 * link made by the CLI is signed, not stored, and gets its row (with no token hash and no inviter) when it
 * is used, which is what makes it work once.
 */
export const operatorInvitations = pgTable(
  "operator_invitations",
  {
    id: text("id").primaryKey(),
    role: text("role", { enum: ["owner", "member", "viewer"] }).notNull(),
    tokenHash: text("token_hash"),
    invitedBy: text("invited_by"),
    createdAt: time("created_at").notNull(),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
    acceptedBy: text("accepted_by"),
    acceptedAt: time("accepted_at"),
  },
  (table) => [uniqueIndex("operator_invitations_token_hash").on(table.tokenHash), index("operator_invitations_expires_at").on(table.expiresAt)],
);

/**
 * An agent an owner put on the team (`docs/team-agents.md`). It has a key of its own and nobody's role. Only the
 * HMAC of the key is kept, so replacing it or deleting the row ends it at once.
 */
export const teamAgents = pgTable("team_agents", {
  id: text("id").primaryKey(),
  /** The owner's name for it, which the team page and the record of changes say. */
  name: text("name").notNull(),
  tokenHash: text("token_hash").notNull().unique(),
  /** When its key stops working. Null for one given out before keys ended, until it is replaced. */
  expiresAt: time("expires_at"),
  /** What an owner chose for it, one for each kind of change. A kind that isn't here asks first. */
  permissions: jsonb("permissions").$type<Array<{ kind: "models" | "prices" | "accounts" | "credit" | "jobs"; mode: "asks" | "own" | "never"; per_day: number | null }>>().notNull().default([]),
  /** Not read since migration `0042_agent_permissions`, which moved it into `permissions`. */
  cancelsPerDay: integer("cancels_per_day").notNull().default(0),
  /** The owner who added it. */
  addedBy: text("added_by").notNull(),
  createdAt: time("created_at").notNull(),
  pausedAt: time("paused_at"),
  lastUsedAt: time("last_used_at"),
  /** The last thing it asked for that it isn't allowed, by the operation's name, and when. */
  refusedOperation: text("refused_operation"),
  refusedAt: time("refused_at"),
});

/**
 * A job an agent on the team is looking into, so no other agent does at the same time. It lapses by itself, and counts
 * only while the agent's key works.
 */
export const teamAgentClaims = pgTable(
  "team_agent_claims",
  {
    jobId: text("job_id").primaryKey(),
    agentId: text("agent_id").notNull().references(() => teamAgents.id, { onDelete: "cascade" }),
    claimedAt: time("claimed_at").notNull(),
    until: time("until").notNull(),
  },
  (table) => [index("team_agent_claims_agent").on(table.agentId)],
);

/** The jobs agents on the team cancelled in the last 24 hours, which is what their limits count. The record of changes says who cancelled what. */
export const teamAgentCancels = pgTable(
  "team_agent_cancels",
  {
    jobId: text("job_id").primaryKey(),
    agentId: text("agent_id").notNull().references(() => teamAgents.id, { onDelete: "cascade" }),
    at: time("at").notNull(),
  },
  (table) => [index("team_agent_cancels_agent_at").on(table.agentId, table.at)],
);

/**
 * Something an agent on the team found wrong and posted for the people on it. It keeps the agent's name as it was, so
 * removing the agent leaves what it said.
 */
export const teamAgentFindings = pgTable(
  "team_agent_findings",
  {
    id: text("id").primaryKey(),
    agentId: text("agent_id").notNull(),
    agentName: text("agent_name").notNull(),
    /** Whether someone on the team asked for it in the console's chat. `agent_id` and `agent_name` are then theirs. */
    byPerson: boolean("by_person").notNull().default(false),
    /** The agent's own words, both of them, as plain text. */
    title: text("title").notNull(),
    detail: text("detail").notNull(),
    createdAt: time("created_at").notNull(),
    /** When someone on the team closed it, and who. Null while it is open. */
    closedAt: time("closed_at"),
    closedBy: text("closed_by"),
    /** The change it proposes, what to and how much. Null for one that only tells. */
    change: text("change", { enum: ["switch_model_off", "switch_model_on", "set_markup", "suspend_account", "resume_account", "add_credit", "cancel_job", "restart_program"] }),
    target: text("target"),
    amount: doublePrecision("amount"),
    /** What became of the change. Null while it waits. */
    decision: text("decision", { enum: ["approved", "declined", "expired", "made"] }),
  },
  (table) => [index("team_agent_findings_agent").on(table.agentId, table.createdAt), index("team_agent_findings_open").on(table.closedAt)],
);

/**
 * What was wrong with the service, and from when to when, for the console's Alerts page. At most one of a kind is open.
 * What agents found is in `team_agent_findings`.
 */
export const serviceAlerts = pgTable(
  "service_alerts",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(),
    /** What was last said of it: "4 jobs failed in the last hour". */
    message: text("message").notNull(),
    startedAt: time("started_at").notNull(),
    /** When it was first seen to be right again. Null while it is wrong. */
    endedAt: time("ended_at"),
  },
  (table) => [uniqueIndex("service_alerts_open").on(table.kind).where(sql`${table.endedAt} is null`), index("service_alerts_ended").on(table.endedAt)],
);

/** A report of a shared character, for the operator to decide. */
export const characterReports = pgTable(
  "character_reports",
  {
    id: text("id").primaryKey(),
    characterSlug: text("character_slug").notNull(),
    characterName: text("character_name").notNull(),
    /** The handle the character was shared under. */
    author: text("author").notNull(),
    /** Who made a kept character, by their opaque id, for the operator's queue. Null for a sample character, and once that account is deleted. */
    authorId: text("author_id"),
    reason: text("reason").notNull(),
    note: text("note"),
    state: text("state", { enum: ["open", "dismissed", "hidden"] }).notNull(),
    /** Who sent it, so one person can't flood the queue. Null once their account is deleted; never sent to anyone. */
    reporterId: text("reporter_id"),
    createdAt: time("created_at").notNull(),
  },
  (table) => [
    // One person has at most one open report of a character; a second changes the first.
    uniqueIndex("character_reports_one_open").on(table.reporterId, table.characterSlug).where(sql`${table.state} = 'open'`),
    index("character_reports_state_created_at").on(table.state, table.createdAt),
    index("character_reports_character_slug").on(table.characterSlug),
  ],
);

/**
 * A report of something made here, for the operator to decide. A file and its words stay in the library and are
 * never copied. A reply in a chat may be kept nowhere but on a device, so its words are here until the decision.
 */
export const resultReports = pgTable(
  "result_reports",
  {
    id: text("id").primaryKey(),
    /** The library item's id (`media_files.media_id`), or for a reply its conversation's and its own. */
    mediaId: text("media_id").notNull(),
    /** The workspace whose library it is in. Null: the reporter's own. */
    workspaceId: text("workspace_id"),
    kind: text("kind", { enum: ["video", "image", "audio", "reply"] }).notNull(),
    /** For a reply: its words. Erased once it is decided, or when whoever reported it is deleted. */
    reply: text("reply"),
    /** For a reply: the message it answers. Erased with it. */
    asked: text("asked"),
    app: text("app"),
    reason: text("reason").notNull(),
    note: text("note"),
    state: text("state", { enum: ["open", "dismissed", "removed"] }).notNull(),
    /** Whose account sent it. Null once that account is deleted. Shown only for a report that came with an API key. */
    reporterId: text("reporter_id"),
    /** What the API key it came with is called. Null when a person reported it themselves. */
    keyName: text("key_name"),
    /** The app's own id for whichever of its users reported it. Empty when there is none, so the index below still holds. */
    endUser: text("end_user").notNull().default(""),
    createdAt: time("created_at").notNull(),
  },
  (table) => [
    // One person has at most one open report of a result; a second changes the first. An app's users count one by one.
    uniqueIndex("result_reports_one_open").on(table.reporterId, table.mediaId, table.endUser).where(sql`${table.state} = 'open'`),
    index("result_reports_state_created_at").on(table.state, table.createdAt),
    index("result_reports_media_id").on(table.mediaId),
  ],
);

/** A character one person chose not to see, with its author, whose other characters go too. */
export const characterBlocks = pgTable(
  "character_blocks",
  {
    userId: text("user_id").notNull(),
    characterSlug: text("character_slug").notNull(),
    author: text("author").notNull(),
    /** Who made a kept character, by their opaque id: everything else of theirs is hidden too. */
    authorId: text("author_id"),
  },
  (table) => [primaryKey({ columns: [table.userId, table.characterSlug] })],
);

/**
 * A character someone made to put on screen (`docs/characters.md`): what they wrote about it, and whose it
 * is by an opaque id. No name of a person is here. `slug` is its public handle and never changes.
 */
export const characters = pgTable(
  "characters",
  {
    id: text("id").primaryKey(),
    slug: text("slug").notNull(),
    ownerId: text("owner_id").notNull(),
    /** The workspace it was made in. Null: the person's own. */
    workspaceId: text("workspace_id"),
    /** Whether everyone in that workspace may use it. */
    shared: boolean("shared").notNull().default(false),
    name: text("name").notNull(),
    tagline: text("tagline").notNull(),
    description: text("description").notNull(),
    greeting: text("greeting").notNull(),
    /** How they look, in words: what a model is told when it draws them. */
    look: text("look").notNull(),
    visibility: text("visibility", { enum: ["private", "public"] }).notNull(),
    mature: boolean("mature").notNull(),
    /** The `media_files.media_id` of their pictures, in order. The first is the portrait. */
    pictureIds: jsonb("picture_ids").$type<string[]>().notNull().default(sql`'[]'::jsonb`),
    /** When the owner said they have the right to use the pictures. Null with no pictures. */
    rightsConfirmedAt: time("rights_confirmed_at"),
    /** Set while the owner is suspended. A held character is shown to its owner only. */
    heldAt: time("held_at"),
    createdAt: time("created_at").notNull(),
    updatedAt: time("updated_at").notNull(),
  },
  (table) => [uniqueIndex("characters_slug").on(table.slug), index("characters_owner_created").on(table.ownerId, table.createdAt), index("characters_visibility_created").on(table.visibility, table.createdAt), index("characters_workspace").on(table.workspaceId)],
);

/** A character the operator took off the instance. */
export const hiddenCharacters = pgTable("hidden_characters", {
  characterSlug: text("character_slug").primaryKey(),
  hiddenAt: time("hidden_at").notNull().defaultNow(),
});

/**
 * What the console's Settings page last saved, laid over the config the instance was deployed with. One row.
 * It is a document on purpose: it is validated whole against the config's schema, read whole and written
 * whole, and never searched by field.
 */
export const instanceSettings = pgTable("instance_settings", {
  /** "instance" for the Settings page's fields, "new-accounts" for what a new person's builder account starts with. */
  id: text("id").primaryKey(),
  settings: jsonb("settings").notNull(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

/**
 * A person's preferences (`docs/preferences.md`), a row a person. `settings` holds only what they changed,
 * and defaults are filled in when it is read, so a new setting needs no migration. Read whole, written by
 * merging, never searched by field. No name or address is ever in it.
 */
export const preferences = pgTable("preferences", {
  userId: text("user_id").primaryKey(),
  settings: jsonb("settings").$type<Record<string, unknown>>().notNull(),
  updatedAt: time("updated_at").notNull(),
});

/** One capability's settings as the console last saved them, in place of what the config says of it. */
export const capabilitySettings = pgTable("capability_settings", {
  app: text("app").primaryKey(),
  enabled: boolean("enabled").notNull(),
  /** Null for no markup of its own: the instance's default applies. */
  markup: doublePrecision("markup"),
  /** Where it appeared. Neither read nor written since 15 December 2026; to be dropped in the release after. */
  surfaces: text("surfaces").array(),
  updatedAt: time("updated_at").notNull().defaultNow(),
});

/**
 * What the instance has noticed and said to operators' phones, and when the checks last ran. One row, so a
 * restart, a second server or a function that has just started doesn't say it all again.
 */
export const alertState = pgTable("alert_state", {
  /** Always "alerts": there is one. */
  id: text("id").primaryKey(),
  /** Whether phones have been told the engine isn't ready. */
  engineDown: boolean("engine_down").notNull().default(false),
  /** Checks in a row that disagree with `engine_down`. */
  engineStreak: integer("engine_streak").notNull().default(0),
  /** The phones' sessions and the people emailed (`email:` and their id) that were told, so "ready again" goes to them and nobody else. */
  engineTold: text("engine_told").array().notNull().default(sql`'{}'::text[]`),
  jobsFailing: boolean("jobs_failing").notNull().default(false),
  jobsLastSeenAt: time("jobs_last_seen_at"),
  /** When recent jobs were last read: they are read less often than the engine is asked. */
  jobsReadAt: time("jobs_read_at"),
  /** Whether phones have been told the oldest waiting job has waited too long, and when that was last so. */
  queueWaiting: boolean("queue_waiting").notNull().default(false),
  queueLastSeenAt: time("queue_last_seen_at"),
  /** What phones were last told of the instance's funds, with what had been put in altogether when they were last seen low or gone. */
  fundsLevel: text("funds_level", { enum: ["enough", "low", "out"] }).notNull().default("enough"),
  fundsFundedCents: bigint("funds_funded_cents", { mode: "number" }).notNull().default(0),
  fundsLastSeenAt: time("funds_last_seen_at"),
  /** Who was told, as in `engine_told`, so "topped up" goes to them and nobody else. */
  fundsTold: text("funds_told").array().notNull().default(sql`'{}'::text[]`),
  reportsLastSentAt: time("reports_last_sent_at"),
  reportsUnannounced: boolean("reports_unannounced").notNull().default(false),
  /** When a round of checks was last started. Whoever moves this forward runs the round; nobody else does. */
  roundClaimedAt: time("round_claimed_at"),
  /** The alerts the webhook set in the environment is told of. Null until an owner chooses, which is all of them. */
  webhookAlerts: text("webhook_alerts").array(),
  webhookTestedAt: time("webhook_tested_at"),
});

/** Where the whole team's alerts go, as owners added them in the console. One set in the environment isn't here. */
export const alertDestinations = pgTable("alert_destinations", {
  id: text("id").primaryKey(),
  /** What the team calls it, such as a channel's name. */
  name: text("name").notNull(),
  /** The service, address and signing secret, sealed. */
  sealed: text("sealed").notNull(),
  /** The alerts it is told of. Null until an owner chooses, which is all of them. */
  kinds: text("kinds").array(),
  testedAt: time("tested_at"),
  createdAt: time("created_at").notNull().defaultNow(),
});

/** The latest calls to each destination. One that didn't arrive waits here to be tried again. */
export const webhookDeliveries = pgTable("webhook_deliveries", {
  seq: bigint("seq", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  /** Sent with every try, so a receiver can tell it has it already. */
  id: text("id").notNull().unique(),
  /** Whose call it is: an `alert_destinations` id, or "env" for the one set in the environment. */
  destination: text("destination").notNull().default("env"),
  /** Which alert. Null for a test. */
  kind: text("kind"),
  message: jsonb("message").notNull(),
  /** When it was last tried. */
  at: time("at").notNull(),
  failures: integer("failures").notNull().default(0),
  /** Why the last try didn't arrive. */
  problem: text("problem"),
  /** When to try next. Null once it has arrived, was given up, or was made out of date by a newer one. */
  nextAt: time("next_at"),
});

/** When Apple or Google last refused the instance's own credentials. Cleared by a send they accept. */
export const pushRefusals = pgTable("push_refusals", {
  platform: text("platform", { enum: ["ios", "android"] }).primaryKey(),
  at: time("at").notNull(),
  detail: text("detail").notNull(),
});

/** What mock-only mode would have sent, newest last. Nothing here ever reaches Apple or Google. */
export const pushOutbox = pgTable("push_outbox", {
  seq: bigint("seq", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  at: time("at").notNull(),
  platform: text("platform", { enum: ["ios", "android"] }).notNull(),
  environment: text("environment", { enum: ["production", "development"] }).notNull(),
  /** The payload as it would have been handed over, less the push token. */
  payload: jsonb("payload").notNull(),
});

/** What a mock-only instance would have emailed, less who to. The newest few, like `push_outbox`. */
export const emailOutbox = pgTable("email_outbox", {
  seq: bigint("seq", { mode: "number" }).primaryKey().generatedAlwaysAsIdentity(),
  at: time("at").notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
});

/**
 * A conversation with the agent, kept whole as the API client shapes it, until the person deletes it.
 */
export const conversations = pgTable(
  "conversations",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** The workspace it was started in. Null: the person's own account. */
    workspaceId: text("workspace_id"),
    /** Null: Studio's. `console`: about the instance, in the console alone. `both`: started there and only made things. */
    place: text("place"),
    title: text("title").notNull(),
    updatedAt: time("updated_at").notNull(),
    record: jsonb("record").notNull(),
  },
  (table) => [index("conversations_owner_updated").on(table.userId, table.workspaceId, table.updatedAt), index("conversations_updated_at").on(table.updatedAt)],
);

/**
 * A person's own engine key, issued for them at sign-in and used again at the next one. The key itself is
 * sealed; `key_id` is the engine's name for it, which the operator console's Keys page lists.
 */
export const builderKeys = pgTable("builder_keys", {
  userId: text("user_id").primaryKey(),
  keyId: text("key_id").notNull(),
  keySealed: text("key_sealed").notNull(),
  issuedAt: time("issued_at").notNull(),
});

/**
 * An API key someone made on the Developers page, for calling the instance's API or connecting an agent
 * (`docs/api-keys.md`). The key itself is shown once and never kept: `token_hash` finds it, and `prefix` is
 * its first characters, for the person to tell their keys apart. It names a person and opens the instance
 * only. What it runs is paid for with the engine key kept for that person in `builder_keys`.
 */
export const apiKeys = pgTable(
  "api_keys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** The workspace it spends from. Where `user_id` names it too, the key is the workspace's, with nobody behind it. Null: a person's own account, or a shared key. */
    workspaceId: text("workspace_id"),
    label: text("label").notNull(),
    prefix: text("prefix").notNull(),
    tokenHash: text("token_hash").notNull(),
    createdAt: time("created_at").notNull(),
    lastUsedAt: time("last_used_at"),
    revokedAt: time("revoked_at"),
    /** Who revoked it: the person whose key it is, or an operator. */
    revokedBy: text("revoked_by", { enum: ["owner", "operator"] }),
    /** Set while the person is suspended. A held key is refused and comes back when they are resumed. */
    heldAt: time("held_at"),
    /** Who made a shared key or a workspace's, whose `user_id` is an account and not a person. Null for a person's own key. */
    madeBy: text("made_by"),
    /** The most it may spend in a calendar month and in a day (UTC), in credits. Null: no limit. A shared key has a budget instead. */
    limitCredits: integer("limit_credits"),
    dailyLimitCredits: integer("daily_limit_credits"),
    /** When it stops by itself. Null: it doesn't. */
    expiresAt: time("expires_at"),
    /** The only models it may run, by their names before any size. Null: every model on offer. */
    models: jsonb("models").$type<string[]>(),
    /** The hash of the key it replaced, and until when that one still works. Null once there is none. */
    previousHash: text("previous_hash"),
    previousUntil: time("previous_until"),
    /** When it was last replaced, which is when the days a rule gives a key start again. */
    replacedAt: time("replaced_at"),
    /** What it was first used for, in its first day: the app, what it cost and why it didn't run. Never what was asked for. */
    firstCall: jsonb("first_call").$type<{ at: string; app: string | null; credits_charged: number | null; refused: string | null }>(),
  },
  (table) => [uniqueIndex("api_keys_token_hash").on(table.tokenHash), index("api_keys_previous_hash").on(table.previousHash), index("api_keys_user_created").on(table.userId, table.createdAt), index("api_keys_created").on(table.createdAt)],
);

/** What each thing a person's key started counts for against its limits, as `agentSpending` does for an agent. */
export const apiKeySpending = pgTable(
  "api_key_spending",
  {
    holderId: text("key_id").notNull().references(() => apiKeys.id, { onDelete: "cascade" }),
    ref: text("ref").notNull(),
    generationId: text("generation_id"),
    credits: numeric("credits", { precision: 14, scale: 4, mode: "number" }).notNull(),
    createdAt: time("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.holderId, table.ref] }), index("api_key_spending_key_created").on(table.holderId, table.createdAt)],
);

/**
 * Where a shared key's app is told that a generation has ended (`docs/api-keys.md`, section 13). The address and
 * what each notice is signed with are sealed: either can be a secret. `host` is all that is shown of the address.
 */
export const apiKeyNotices = pgTable("api_key_notices", {
  keyId: text("key_id").primaryKey(),
  /** The account of the key, whose generations are told of. */
  accountId: text("account_id").notNull(),
  host: text("host").notNull(),
  addressSealed: text("address_sealed").notNull(),
  /** When one was last sent, and why it didn't arrive. */
  lastAt: time("last_at"),
  problem: text("problem"),
  testedAt: time("tested_at"),
});

/**
 * A file someone sent from a device, or one a job made: a ticket to send it while `pending`, an item in a
 * library once `stored`. A made file is written by the server and its `id` is its generation's.
 * The file itself is in object storage under `object_key`; nothing of it is here. A row that stays pending
 * past `expires_at` was abandoned, and the sweep removes it and whatever arrived for it.
 */
export const mediaFiles = pgTable(
  "media_files",
  {
    /** The ticket's id. */
    id: text("id").primaryKey(),
    /** The library item's id, and the address the file is read at. */
    mediaId: text("media_id").notNull(),
    userId: text("user_id").notNull(),
    /** The workspace whose library it is in. Null: the person's own. */
    workspaceId: text("workspace_id"),
    kind: text("kind", { enum: ["image", "video"] }).notNull(),
    contentType: text("content_type").notNull(),
    sizeBytes: bigint("size_bytes", { mode: "number" }).notNull(),
    title: text("title").notNull(),
    aspect: text("aspect", { enum: ["16:9", "9:16", "1:1"] }).notNull(),
    objectKey: text("object_key").notNull(),
    state: text("state", { enum: ["pending", "stored"] }).notNull(),
    /** Sent from a device to the library, made by a job, or sent to be a character's picture. */
    source: text("source", { enum: ["upload", "generation", "character"] }).notNull().default("upload"),
    /** What a made file was asked for with. Null for an upload. */
    app: text("app"),
    prompt: text("prompt"),
    /** A video's length, size and frame rate, read from the file. Null for a picture, and for one not read yet. */
    clip: jsonb("clip"),
    /** When whoever added it shared it with everyone in its workspace. Null: it is theirs alone. */
    sharedAt: time("shared_at"),
    createdAt: time("created_at").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (table) => [uniqueIndex("media_files_media_id").on(table.mediaId), index("media_files_user_id").on(table.userId), index("media_files_workspace_id").on(table.workspaceId), index("media_files_state_expires_at").on(table.state, table.expiresAt)],
);

/**
 * A generation: the engine's job someone started, and the library item it became. The job and what it cost are
 * the engine's; this is what the instance needs to ask about it, and to copy its result out before the engine
 * drops it. It holds no price and no balance.
 */
export const generations = pgTable(
  "generations",
  {
    /** Also the job's `operation_ref`, so sending it again never starts a second job. */
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    /** The workspace it was made in. Null: the person's own account. */
    workspaceId: text("workspace_id"),
    /** The API key that started it (`api_keys.id`). Null: a signed-in person did. */
    apiKeyId: text("api_key_id"),
    app: text("app").notNull(),
    /** The engine's id for the job. Null until the engine has answered. */
    jobId: text("job_id"),
    /** Exactly what was sent, so that sending it again is the same request. */
    submission: jsonb("submission").notNull(),
    profile: text("profile").notNull(),
    request: jsonb("request").notNull(),
    inputs: jsonb("inputs").notNull(),
    /** Where its inputs were handed over from: short-lived addresses, taken off when it ends. */
    handed: jsonb("handed"),
    state: text("state", { enum: ["queued", "running", "succeeded", "failed"] }).notNull(),
    failureCode: text("failure_code"),
    /** Whether a runner was paid. Says nothing of how much, which is the engine's to answer. */
    paid: boolean("paid").notNull().default(false),
    mediaId: text("media_id"),
    /** When the engine drops its copy of the result. */
    resultExpiresAt: time("result_expires_at"),
    checkedAt: time("checked_at"),
    /** Until when one request has the result to itself, so two never copy it at once. */
    collectingUntil: time("collecting_until"),
    createdAt: time("created_at").notNull(),
    startedAt: time("started_at"),
    endedAt: time("ended_at"),
    /** When what a failed one cost is next looked at, to be given back. Null: nothing to look at. */
    settleAt: time("settle_at"),
    givenBackAt: time("given_back_at"),
    /** When to next tell the app that started it that it has ended, which waits until it has. Null: nothing to tell. */
    noticeAt: time("notice_at"),
    noticeFailures: integer("notice_failures").notNull().default(0),
    /** Since when it waits in line without having been sent, because an update is going in (`docs/updates.md`). Null: it was sent. */
    heldAt: time("held_at"),
    /** When one that waited in line was sent. Null: it was sent as it was created, or still waits. */
    sentAt: time("sent_at"),
  },
  (table) => [index("generations_held").on(table.heldAt), index("generations_owner_created").on(table.userId, table.workspaceId, table.createdAt), index("generations_workspace_created").on(table.workspaceId, table.createdAt), index("generations_state_checked").on(table.state, table.checkedAt), index("generations_job_id").on(table.jobId), index("generations_settle").on(table.settleAt), index("generations_given_back").on(table.userId, table.givenBackAt), index("generations_notice").on(table.userId, table.noticeAt)],
);

/**
 * Who each job of a shared key was for, by the app's own id for its customer, with a copy of what the engine finally
 * said it cost (`docs/customer-costs.md`). Apart from `generations`, whose rows go when a result is deleted and which
 * has none for a job run directly. It is for adding up: nothing is charged or refused from it.
 */
export const customerJobs = pgTable(
  "customer_jobs",
  {
    /** The generation's id, or the job's for one run directly. */
    id: text("id").primaryKey(),
    jobId: text("job_id"),
    /** The shared key's account. */
    accountId: text("account_id").notNull(),
    /** Null: the app named nobody. */
    customer: text("customer"),
    app: text("app").notNull(),
    createdAt: time("created_at").notNull(),
    /** What the network was paid, in dollars. Null until it is final. */
    costUsd: numeric("cost_usd", { precision: 18, scale: 9, mode: "number" }),
    failedUsd: numeric("failed_usd", { precision: 18, scale: 9, mode: "number" }).notNull().default(0),
    /** When its cost is next asked for. Null: never again. */
    checkAt: time("check_at"),
  },
  (table) => [index("customer_jobs_created").on(table.createdAt), index("customer_jobs_account_created").on(table.accountId, table.createdAt), index("customer_jobs_customer").on(table.accountId, table.customer), index("customer_jobs_job_id").on(table.jobId), index("customer_jobs_check").on(table.checkAt)],
);

/**
 * A link that lets new people make an ordinary account on an instance that isn't open to everyone
 * (`docs/developer-only-instance.md`, S10). One link admits up to `max_uses` people. Only the HMAC of its
 * token is kept.
 */
export const personInvitations = pgTable(
  "person_invitations",
  {
    id: text("id").primaryKey(),
    /** What the operator called it, for their own reference. */
    label: text("label").notNull(),
    tokenHash: text("token_hash").notNull(),
    maxUses: integer("max_uses").notNull(),
    /** How many people it has admitted. Never more than `max_uses`. */
    used: integer("used").notNull().default(0),
    invitedBy: text("invited_by"),
    createdAt: time("created_at").notNull(),
    expiresAt: time("expires_at").notNull(),
    revokedAt: time("revoked_at"),
  },
  (table) => [uniqueIndex("person_invitations_token_hash").on(table.tokenHash), index("person_invitations_created_at").on(table.createdAt)],
);

/** Who came in through which link, by the provider's opaque id. No name and no email. */
export const personInvitationJoins = pgTable(
  "person_invitation_joins",
  {
    invitationId: text("invitation_id").notNull(),
    userId: text("user_id").notNull(),
    joinedAt: time("joined_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.invitationId, table.userId] }), index("person_invitation_joins_user").on(table.userId)],
);

/**
 * Everyone who has been in a workspace (`docs/workspaces.md`, section 11): the name and email they last came in with,
 * which the other members are shown. `email_hash` finds the invitations waiting for an address.
 */
export const workspacePeople = pgTable(
  "workspace_people",
  {
    userId: text("user_id").primaryKey(),
    identitySealed: text("identity_sealed").notNull(),
    emailHash: text("email_hash"),
    createdAt: time("created_at").notNull(),
  },
);

/** A workspace: a balance, a library and people. A person's own has their id, so what they had before is already in it. */
export const workspaces = pgTable(
  "workspaces",
  {
    id: text("id").primaryKey(),
    nameSealed: text("name_sealed").notNull(),
    status: text("status", { enum: ["active", "paused"] }).notNull(),
    ownerId: text("owner_id").notNull(),
    /** Whose money it spends. The company's are the instance's own. */
    paidBy: text("paid_by", { enum: ["instance", "customer"] }).notNull(),
    createdAt: time("created_at").notNull(),
  },
  (table) => [index("workspaces_paid_by").on(table.paidBy, table.createdAt)],
);

export const workspaceMembers = pgTable(
  "workspace_members",
  {
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    role: text("role", { enum: ["owner", "admin", "member"] }).notNull(),
    joinedAt: time("joined_at").notNull(),
    /** The most they may spend in a calendar month, in credits. Null: no limit of their own. */
    limitCredits: numeric("limit_credits", { precision: 14, scale: 4, mode: "number" }),
  },
  (table) => [primaryKey({ columns: [table.workspaceId, table.userId] }), index("workspace_members_user").on(table.userId)],
);

/**
 * Who in a workspace started each of its jobs, with a copy of what the engine finally said it cost (`docs/workspaces.md`,
 * section 11.11). Until then it counts for what it was quoted at. It is for holding people to their limits and for
 * showing who used what: the balance is the payment provider's.
 */
export const workspaceJobs = pgTable(
  "workspace_jobs",
  {
    /** The generation's id, or the job's for one run directly. */
    id: text("id").primaryKey(),
    jobId: text("job_id"),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    /** Null: an API key of the workspace's own started it, or whoever did has deleted their account. */
    userId: text("user_id"),
    keyId: text("key_id"),
    app: text("app").notNull(),
    credits: numeric("credits", { precision: 14, scale: 4, mode: "number" }).notNull(),
    createdAt: time("created_at").notNull(),
    costUsd: numeric("cost_usd", { precision: 18, scale: 9, mode: "number" }),
    failedUsd: numeric("failed_usd", { precision: 18, scale: 9, mode: "number" }).notNull().default(0),
    checkAt: time("check_at"),
  },
  (table) => [index("workspace_jobs_person").on(table.workspaceId, table.userId, table.createdAt), index("workspace_jobs_user").on(table.userId), index("workspace_jobs_check").on(table.checkAt)],
);

/**
 * An invitation to a workspace: a link that works once. Its owner and admins can copy it again while it waits, so the
 * token is kept sealed beside the HMAC that finds it.
 */
export const workspaceInvitations = pgTable(
  "workspace_invitations",
  {
    id: text("id").primaryKey(),
    workspaceId: text("workspace_id").notNull().references(() => workspaces.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["admin", "member"] }).notNull(),
    /** The address it is for, or null for whoever has the link. */
    emailSealed: text("email_sealed"),
    emailHash: text("email_hash"),
    invitedBy: text("invited_by").notNull(),
    tokenHash: text("token_hash").notNull(),
    tokenSealed: text("token_sealed").notNull(),
    status: text("status", { enum: ["pending", "accepted", "declined", "revoked"] }).notNull(),
    createdAt: time("created_at").notNull(),
    expiresAt: time("expires_at").notNull(),
  },
  (table) => [uniqueIndex("workspace_invitations_token_hash").on(table.tokenHash), index("workspace_invitations_workspace").on(table.workspaceId, table.createdAt), index("workspace_invitations_email").on(table.emailHash)],
);

/**
 * What each fund had been given in all, whenever that was seen to have changed (`docs/monthly-statements.md`). No provider says
 * when money came in, so a statement tells it from these. It is a note of the provider's own total and never a balance.
 */
export const fundingReadings = pgTable(
  "funding_readings",
  {
    grantId: text("grant_id").notNull(),
    fundedUsd: text("funded_usd").notNull(),
    seenAt: time("seen_at").notNull(),
    /** How much ETH the rise was, where the instance saw it arrive. */
    eth: text("eth"),
  },
  // The same total is written down once, however many servers see it.
  (table) => [primaryKey({ columns: [table.grantId, table.fundedUsd] })],
);
