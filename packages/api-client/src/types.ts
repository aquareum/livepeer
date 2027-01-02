import type { VideoResolution } from "@livepeer/config/session-apps";

import type { WorkspaceRole } from "./provider/types";

/**
 * Types shaped on the engine's real responses (livepeer-builder `GET /v1/offerings`,
 * `GET /v1/allowance`). See docs/research/engine.md. Amounts are decimal strings.
 */

export type InteractionMode = "single-shot" | "persistent";

export interface RatePoint {
  amount: string;
  currency: string;
  unit: string;
  price_usd: string | null;
  source: string;
  observed_at: string;
  observed_by: string;
}

/** One row of `GET /v1/offerings`. Identity is (app, currency, unit). */
export interface Offering {
  app: string;
  modes: InteractionMode[];
  rate_low: RatePoint | null;
  rate_high: RatePoint | null;
  rate_status: string;
  stale: boolean;
  runner_count: number;
  ready_count: number;
  observed_at: string;
}

/** The model behind an app, read from its runners' descriptions. Media tools and other apps without a model have none. */
export interface AppModel {
  app: string;
  /** The model's id as its runners report it, e.g. `qwen3.8-27b`. Several runners with different models are joined with " or ". */
  model: string;
  /** The largest context any of its runners allows, in tokens; `null` when none say. */
  context_tokens: number | null;
}

/** What a run costs the person, in credits: the least and, where compute operators differ, the most. */
export interface RunPrice {
  credits: number;
  most: number | null;
  /** One price for each run, or by the time it takes. */
  per: "run" | "hour";
}

/** Something on offer as the interface lists it: where it is used, what it costs the person, and how it is run. */
export interface CatalogueModel {
  offering: Offering;
  /** What sort of work it does, in a few words. */
  kind: string;
  /** Where the instance presents it: "Chat, Create", or "Catalogue, API and MCP only". */
  placement: string;
  price: RunPrice | null;
  /** How a single request runs it. Null for one that only opens a session. */
  run: {
    /** What it makes, for one asked through create_generation. Null for one that is sent the request as written, by run_capability. */
    makes: "image" | "video" | null;
    /** A request to start from. */
    request: Record<string, unknown>;
  } | null;
}

/** A language model the agent can run on: one app serving it, with what the menu needs to show. */
export interface AgentModel {
  app: string;
  /** The model's id, e.g. `qwen3.8-27b`. */
  model: string;
  context_tokens: number | null;
  /** No runner is free right now, so a job would queue. */
  busy: boolean;
}

export interface EngineMoney {
  amount: string;
  currency: string;
}

/** One of a person's own jobs. */
export interface OwnJob {
  id: string;
  app: string;
  /** `cancelled` is one ended while it waited, which cost nothing. `uncertain` is one the engine can't say the end of. */
  state: "queued" | "running" | "succeeded" | "failed" | "uncertain" | "cancelled";
  /** What the network charged, in dollars. Null until it is final, or where it can't be read. */
  cost_usd: string | null;
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
}

/** `GET /v1/allowance`: an allocation's amounts as the provider reports them. */
export interface Allowance {
  allocation_id: string;
  /** The provider's own status string. */
  status: string;
  granted: EngineMoney | null;
  spent: EngineMoney | null;
  available: EngineMoney | null;
}

/** A user's budget in the provider's currency: what was granted, spent and is left. */
export interface BudgetSummary {
  granted: string;
  spent: string;
  available: string;
  currency: string;
}

/** A user's balance in credits: their allocation's available amount after the instance's markup rule. */
export interface CreditBalance {
  credits: number;
  /** Set for a member of a workspace, who isn't told what is left: every amount here is then zero and means nothing. */
  withheld?: true;
  allowance: BudgetSummary;
}

export type MediaKind = "video" | "image" | "audio";

/** Stand-in artwork for mocked media, until real outputs exist. */
export interface MockArtwork {
  hues: [number, number, number];
  seed: number;
}

/** An example in the instance's gallery. Instance content; no engine endpoint. */
export interface ShowcaseItem {
  id: string;
  kind: MediaKind;
  app: string;
  title: string;
  prompt: string;
  aspect: "16:9" | "9:16" | "1:1";
  duration_seconds: number | null;
  /** A still of the result, when there is one. Tiles without one show `artwork`. */
  image: string | null;
  artwork: MockArtwork;
}

export interface PromptStarter {
  id: string;
  label: string;
  app: string;
  examples: string[];
}

export type GenerationState = "queued" | "running" | "succeeded" | "failed";

export interface GenerationRequest {
  kind: MediaKind;
  app: string;
  prompt: string;
  aspect: "16:9" | "9:16" | "1:1";
  /** Video and audio only. */
  duration_seconds: number | null;
  /** Video only. */
  resolution: VideoResolution | null;
  negative_prompt?: string;
  /**
   * The inputs below are each a library item's id, or an address (a path on this instance or a link), as a
   * cast character's portrait is. Which a capability takes is in `APP_INPUTS`.
   */
  /** Image-to-video only: the image the shot starts from, such as a character's portrait. */
  first_frame?: string;
  /** Image-to-video only: the image the shot ends on. */
  last_frame?: string;
  /** Images the result should follow: a subject, a place, a style. */
  references?: string[];
  /** The video or picture to change. Video-to-video and image-edit can't run without one. */
  source?: string;
  /** From a shared key only: the app's own id for whichever of its customers this is for. */
  customer?: string;
}

export type GenerationInputRole = "first_frame" | "last_frame" | "reference" | "source";

/** One input a generation was made from, described for a tile when the job was made. */
export interface GenerationInput {
  role: GenerationInputRole;
  /** The library item, or null for an input given as an address. */
  media_id: string | null;
  kind: "image" | "video";
  title: string;
  /** A still of it, when there is one. */
  image: string | null;
}

/**
 * Why a generation didn't finish, in words a tile can branch on. `cancelled` is the person's own doing and
 * cost nothing; `outcome_unknown` is a job that may have been paid for and whose end nobody saw.
 */
export type GenerationFailureCode =
  | "cancelled"
  | "no_capacity"
  | "not_available"
  | "insufficient_credits"
  | "account_paused"
  | "failed"
  | "result_too_large"
  | "result_lost"
  | "outcome_unknown";

export interface GenerationFailure {
  code: GenerationFailureCode;
  /** One sentence for the person, saying what happened and whether it cost anything. */
  message: string;
}

/** An async generation job, as the instance follows it (docs/generation.md). */
export interface Generation {
  id: string;
  state: GenerationState;
  /** How far along it is, from 0 to 1, when whoever runs it says. The engine doesn't, so this is null. */
  progress: number | null;
  /** How long a job like this usually takes once it starts, in seconds, when that is known. */
  typical_seconds: number | null;
  /** Exactly what was asked for. */
  request: GenerationRequest;
  /** The request's inputs, each with its title and still. Empty for a job made from words alone. */
  inputs: GenerationInput[];
  /** What it costs: the quote while it is in flight, and what was really charged once `credits_final`. */
  credits_charged: number;
  credits_final: boolean;
  /** Set when the state is `failed`. A cancelled job is a failed one whose code is `cancelled`. */
  failure: GenerationFailure | null;
  /** The library item it became, once it has succeeded and been kept. */
  media_id: string | null;
  /** The instance's own address for the picture it became. Null for a video, and until there is one. */
  image: string | null;
  /** The instance's own address for the video it became, to play or download. Null for a picture, and until there is one. */
  video: string | null;
  created_at: string;
  artwork: MockArtwork;
}

/** Which generations to list. */
export interface GenerationFilter {
  /** Only those still waiting or being made. */
  open?: boolean;
}

export type DataSource = "live" | "mock";

export type AgentStepState = "pending" | "running" | "done";

/** One thing the agent did: a decision, a tool call against a capability, or a review of its own output. */
export interface AgentStep {
  id: string;
  kind: "plan" | "tool" | "review";
  title: string;
  detail: string;
  /** The capability called, for tool and review steps. */
  app: string | null;
  state: AgentStepState;
}

/** A picture or a video that went with a message, as the conversation shows it. */
export interface AttachedMedia {
  /** Its library id. */
  id: string;
  kind: MediaKind;
  title: string;
  aspect: "16:9" | "9:16" | "1:1";
  image: string | null;
  video: string | null;
  artwork: MockArtwork;
}

export interface UserMessage {
  id: string;
  role: "user";
  text: string;
  /** What was attached. Absent when nothing was, and in messages kept before it was. */
  attachments?: AttachedMedia[];
  /** The character the message asked to put on screen, if any. */
  cast: CharacterCast | null;
  /** The language model the user picked to run the agent; `null` was Auto. */
  agent_model: string | null;
  created_at: string;
}

export interface AgentMessage {
  id: string;
  role: "agent";
  state: "working" | "done";
  steps: AgentStep[];
  /** The reply, once the agent has finished. */
  text: string | null;
  /** Generations produced in this turn; each can be opened in the studio. */
  generation_ids: string[];
  /** Set when the turn analysed a video. */
  analysis: VideoAnalysis | null;
  /** What the console's chat read for its answer. Never on a Studio reply. */
  found?: Found;
  /** Something priced and waiting for a yes, in the console's chat. */
  offer?: Offer;
  /** A change to the instance, in the console's chat. It is made only when the person presses for it. */
  change?: ChangeOffer;
  elapsed_ms: number;
  created_at: string;
}

/** A line of what the console's chat found: a job, a person or a model, with its figure. */
export interface FoundRow {
  label: string;
  note: string | null;
  value: string;
  /** The model it is about, for its mark. */
  app?: string;
  /** The job it is, by id, where it is one. */
  job?: string;
  /** What pressing it says, where it is one of the things a question is about. */
  says?: string;
  /** What a program wrote, behind a press, where it is something that went wrong. */
  lines?: FoundLine[];
}

/** A line of a program's log, with what is private taken out. */
export interface FoundLine {
  at: string;
  text: string;
}

export interface Found {
  rows: FoundRow[];
  /** Where the rest of it is in the console, and what the way there is called. */
  more?: { label: string; href: string };
  /** The jobs the answer is about, by id. */
  jobs: string[];
  /** Where a newer version is started from, when the question was about that. */
  update?: UpdateOffer;
}

/** A newer version of a part of the instance. */
export interface UpdateOffer {
  title: string;
  effect: string;
  /** Where it is started, on GitHub. */
  href?: string;
  /** What to paste on the server, where it is started there. */
  command?: string;
  /** The version the button here installs, where the server has the helper that does it. */
  version?: string;
}

/** What a picture or a video would be, and its price in words. */
export interface Offer {
  kind: "image" | "video";
  prompt: string;
  spec: string;
  price: string;
}

/**
 * A change to the instance that the console's chat offers. What it is made to was found by the host and not by the
 * model. Sent: it was put to the team by someone whose role doesn't allow it.
 */
export interface ChangeOffer {
  change: AgentProposalChange;
  /** A model's name on the network, an account's id, a job's, or one of the instance's programs. */
  target: string;
  amount: number | null;
  /** "switch off Text to video". */
  asks: string;
  /** "switched off Text to video". */
  did: string;
  /** What it means for people, in a sentence or two. */
  effect: string;
  state: "waiting" | "made" | "declined" | "sent" | "gone";
  /** What the team answered one that was sent. Null until they do. */
  answer?: "approved" | "declined" | "expired" | null;
}

export type Message = UserMessage | AgentMessage;

export interface ConversationSummary {
  id: string;
  title: string;
  updated_at: string;
}

export interface Conversation extends ConversationSummary {
  messages: Message[];
}

export interface SendMessageInput {
  text: string;
  /** Capability the user picked, or null to let the agent choose. */
  app: string | null;
  aspect: "16:9" | "9:16" | "1:1";
  duration_seconds: number;
  /** Library items attached to the message. */
  attachment_ids?: string[];
  /** A character to put on screen: its portrait is the first frame, its description how it behaves. */
  character_slug?: string;
  /** The language model that runs the agent for this message; absent lets the agent choose. */
  agent_model?: string;
  /**
   * What was said so far, as the device kept it. Only read when the instance no longer has the conversation:
   * it keeps them only for a while unless its operator keeps chats, so the device carries the rest.
   */
  history?: HistoryEntry[];
  /**
   * What the person's device remembers that fits this message (`docs/memory.md`), as plain sentences. The agent
   * is shown them for this turn. They are never written into the conversation or kept anywhere.
   */
  memories?: string[];
}

/** One message at the end of a conversation, as memories are written from it. */
export interface MemoryWindowEntry {
  role: "user" | "agent";
  text: string;
}

/** A memory as the instance writes it, for the device to keep: one plain sentence about the person. */
export interface MemoryDraft {
  text: string;
  /** 1 to 10, and 10 matters most. */
  importance: number;
}

/** Vectors for some texts, in the order the texts were given. */
export interface Embeddings {
  /** The model that made them, which a device keeps beside each vector. Null when nothing can make one right now. */
  model: string | null;
  /** How long each vector is. 0 when there are none. */
  dimensions: number;
  /** Each vector scaled to unit length, one signed byte a number, in base64. Empty when `model` is null. */
  vectors: string[];
}

/** One message of a conversation as a device keeps it: who said it and the words. */
export interface HistoryEntry {
  id: string;
  role: "user" | "agent";
  text: string;
  /** The library ids of what was attached to it. Any that aren't the person's own are left out. */
  attachment_ids?: string[];
  created_at: string;
}

/** Something in the user's library: an upload or a generation, with what the product understood about it. */
export interface MediaItem {
  id: string;
  kind: MediaKind;
  source: "generation" | "upload" | "recording";
  title: string;
  /** Automatic description, from a video understanding capability. */
  description: string;
  tags: string[];
  app: string | null;
  prompt: string | null;
  aspect: "16:9" | "9:16" | "1:1";
  duration_seconds: number | null;
  created_at: string;
  /** A still of the media, when there is one. Tiles without one show `artwork`. */
  image: string | null;
  /** The instance's own address for the file, when it is a video this instance keeps and can play. */
  video: string | null;
  artwork: MockArtwork;
  /** In a workspace's library, the name of the member who made or added it. Null where there is no workspace. */
  made_by: string | null;
  /** Whether the person asking made or added it. Only they can share it or delete it. Absent from an instance of an earlier version. */
  mine?: boolean;
  /** Whether everyone in its workspace can see it. Until it is shared, only who made it can. Absent from an instance of an earlier version. */
  shared?: boolean;
}

/** What a client says about a file from the device before it sends it. */
export interface UploadRequest {
  kind: "image" | "video";
  /** The file's name, which becomes the library item's title. */
  name: string;
  content_type: string;
  size_bytes: number;
  /** The nearest of the three shapes, when the client knows it. */
  aspect?: "16:9" | "9:16" | "1:1";
  /** What the file is for. A character's picture is kept out of the library and goes when the character does. */
  purpose?: "library" | "character";
}

/** Leave to send one file: where to send its bytes, how, and until when. */
export interface UploadTicket {
  id: string;
  /**
   * Where to send the file. The address is its own permission: send no sign-in with it. It is on the
   * instance's storage service, or starts with "/" when the instance itself takes the file.
   */
  url: string;
  method: "PUT";
  /** Headers to send with the file, exactly as given. */
  headers: Record<string, string>;
  max_bytes: number;
  /** Until when the address is good. Ask again after that. */
  expires_at: string;
}

export interface Character {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  /** How the character opens a conversation. */
  greeting: string;
  /** How they look, in words: what a model is told when it draws them. Empty falls back to the description. */
  look: string;
  /** The handle it was shared under. Empty on an instance that keeps characters, where the maker isn't shown. */
  author: string;
  visibility: "private" | "public";
  /** In a workspace, whether everyone in it may use them. A public one is everyone's already. */
  shared?: boolean;
  mature: boolean;
  /** Can take a live voice or video call. */
  calls: boolean;
  tags: string[];
  rating: number;
  chats: number;
  mine: boolean;
  /** A portrait, when there is one. Without one, `artwork` stands in with the name's initial. */
  image: string | null;
  /** Their pictures, the portrait first. At most four. */
  pictures: CharacterPicture[];
  artwork: MockArtwork;
}

/** One picture of a character: the file's id, and the address it is read at. */
export interface CharacterPicture {
  id: string;
  url: string;
}

/** Who a request puts on screen: just enough of a character to show and to start a shot from. */
export type CharacterCast = Pick<Character, "slug" | "name" | "image">;

export interface CharacterInput {
  name: string;
  tagline: string;
  description: string;
  greeting: string;
  look?: string;
  visibility: "private" | "public";
  /** In a workspace, whether everyone in it may use them. */
  shared?: boolean;
  mature: boolean;
  /** The files that are their pictures, in order, the portrait first. Each is a picture of the person's own. */
  picture_ids?: string[];
  /** The person says they have the right to use the pictures and that anyone shown agreed. Needed with the first picture. */
  rights_confirmed?: boolean;
}

/** Who can see a job, per way of running the instance. The same words on every surface. */
export interface PrivacyTier {
  name: string;
  /** Set when the tier isn't plainly available, such as "Planned, not available". */
  status: string | null;
  summary: string;
  instance_sees: string;
  compute_sees: string;
}

/** How this instance treats what people make, in plain words. */
export interface PrivacyDescription {
  /** Whether the instance keeps prompts and outputs on its servers. */
  retains_chats: boolean;
  tiers: PrivacyTier[];
  /** Where to read the code that does what the tiers say. Absent from an instance of an earlier version. */
  source?: string;
}

/** Why someone reported a character, or something they made. */
export type ReportReason = "sexual" | "hateful" | "violent" | "impersonation" | "spam" | "other";

/** A report of a public character, as the operator reviews it. Who reported it is kept, never shown. */
export interface CharacterReport {
  id: string;
  character_slug: string;
  character_name: string;
  author: string;
  reason: ReportReason;
  /** What the person added in their own words. */
  note: string | null;
  created_at: string;
  /** Open until the operator acts: dismissed leaves the character up; hidden takes it off the instance. */
  state: "open" | "dismissed" | "hidden";
}

/** What a report of something made here is about: a file in the library, or the agent's reply in a chat. */
export type ReportedKind = "video" | "image" | "audio" | "reply";

/** A report of something made here, as whoever sent it is answered. Who reported it is kept, never shown. */
export interface ResultReport {
  id: string;
  /** What was made. */
  kind: ReportedKind;
  /** What made it. Null for a reply. */
  app: string | null;
  reason: ReportReason;
  /** What the person added in their own words. */
  note: string | null;
  created_at: string;
  /** Open until the operator acts: dismissed leaves the result where it is; removed deletes it. A reply is only ever dismissed, since it is kept by whoever got it. */
  state: "open" | "dismissed" | "removed";
  /** For a report an app sent with an API key: that app's own id for whichever of its users reported it. */
  end_user: string | null;
}

/** The API key a report came with. */
export interface ReportKey {
  /** What the key is called. */
  name: string;
  /** Whose key it is, by id. Null for a shared key, which is no one person's. */
  account_id: string | null;
  /** Their name, where sign-in has one. */
  account_name: string | null;
}

/**
 * The same report as the operator reviews it. A result is private to whoever made it, so the operator can open
 * it only while its report is open, and only with a role that decides reports.
 */
export interface ReportedResult extends ResultReport {
  /** Whether it can be opened now. False once the report is decided, or its owner has deleted it. */
  there: boolean;
  /** The words it was made from, or the message a reply answers, while it can be opened. */
  prompt: string | null;
  /** The words of a reply, while it can be read. */
  reply: string | null;
  /** Where the picture is, or a still of a video that has no file here, for a browser signed in to the console. */
  image: string | null;
  /** Where the video is, for a browser signed in to the console. */
  video: string | null;
  /** Where the sound is, for a browser signed in to the console. */
  audio: string | null;
  /** The API key an app sent it with, and whose key it is. Null when a person reported it themselves, who is never named. */
  sent_with: ReportKey | null;
}

/** Where a phone can read a reported file, for a few minutes. */
export interface ReportedFile {
  address: string;
}

/** A character someone blocked: it, and everything else by its author, is hidden from them. */
export interface CharacterBlock {
  character_slug: string;
  author: string;
}

/**
 * What a new key was first used for, noted for a day after it is made so that its maker can see that it works. Something it
 * made takes the place of a call that was refused or made nothing, and is then what stays.
 */
export interface FirstCall {
  at: string;
  /** What it ran, or asked to. Null for a call that only read something. */
  app: string | null;
  /** What it was charged, or the quote while it is being made. Null for a call that made nothing. */
  credits_charged: number | null;
  /** Why nothing ran, in the words the caller was given. Null for a call that worked. */
  refused: string | null;
}

export interface ApiKey {
  id: string;
  label: string;
  /** First characters only; the full key is shown once, when created. */
  prefix: string;
  created_at: string;
  last_used_at: string | null;
  /**
   * `suspended`: held while its person's account is suspended. It works again when they are resumed. `expired`: its
   * end date has passed. It works again if it is given a later one.
   */
  status: "active" | "revoked" | "suspended" | "expired";
  /** Who revoked it: the person whose key it is, or an operator of the instance. Null while it isn't revoked. */
  revoked_by: "owner" | "operator" | null;
  /** In a workspace, the name of the member who made the key. Null for a personal key. */
  created_by: string | null;
  /** What it may spend and has. Null for a shared key, which has a budget of its own. */
  spending: ApiKeySpending | null;
  /** When it stops working by itself. Null: it doesn't. */
  expires_at: string | null;
  /** The only models it may run, each by its name before any size (`modelOf`). Null: every model on offer. */
  models: string[] | null;
  /** It was replaced, and the key before it still works until then. Null once that has stopped. */
  replaced_until: string | null;
  /** The latest it can end, by what the owners of the instance hold everyone's keys to. Null: whenever its person likes. */
  ends_by: string | null;
  /** What it was first used for. Null until it is used, and for a key that was first used more than a day after it was made. */
  first_call: FirstCall | null;
}

/** The most a key may spend in a calendar month and in a day (UTC), and what it has. A limit that is null isn't there. */
export interface ApiKeySpending {
  limit_credits: number | null;
  daily_limit_credits: number | null;
  spent_credits: number;
  spent_today_credits: number;
}

/** A key a bearer token belongs to, and the workspace whose credit it spends (null for a personal key). */
export interface VerifiedApiKey extends ApiKey {
  workspace_id: string | null;
  /**
   * Whose key it is, by their id at the identity provider: the person it acts as, and whose allowance it
   * spends. A shared key's is an account of its own. Null for a person's key in mock-only mode, where nobody stands behind it.
   */
  user_id: string | null;
}

export interface CreatedApiKey extends ApiKey {
  /** The full key. Returned once. */
  secret: string;
}

/** A person's keys as Studio shows them, with what it takes to change them. */
export interface OwnApiKeys {
  keys: ApiKey[];
  /** What every personal key here is held to. Null for each is no such rule. */
  rules: { max_days: number | null; limit_credits: number | null; models: string[] | null };
  /** Until when a key can be made or replaced without confirming who it is again. Null when they have to first. */
  confirmed_until: string | null;
}

/** Someone has just confirmed that it is them. */
export interface PersonConfirmed {
  confirmed_until: string;
}

export interface Preferences {
  /** Confirmed to be 18 or over. Required before adult content can be switched on. */
  ageConfirmed: boolean;
  adultContent: boolean;
  confirmBeforeSpending: boolean;
  enterSends: boolean;
  defaultAspect: "16:9" | "9:16" | "1:1";
  defaultDuration: number;
  /** Whether the agent is told what the person's device remembers. The memories themselves stay on each device. */
  memory: boolean;
  /** Whether new memories are written as the person talks. Off leaves what is kept in use. */
  makeMemories: boolean;
}

/** What a run or a job cost, as far as is known. */
export interface RunCost {
  credits_charged: number;
  /** Whether `credits_charged` is what it finally cost. False until the engine has settled it. */
  credits_final: boolean;
}

export interface CapabilityRun extends RunCost {
  /** The job it ran as, to ask for its cost with once it settles. Null when no job was named. */
  job_id: string | null;
  app: string;
  request: unknown;
  response: unknown;
  status: number;
  elapsed_ms: number;
}

/** A moment an understanding capability found in a video. */
export interface VideoMoment {
  at_seconds: number;
  label: string;
}

export interface VideoAnalysis {
  summary: string;
  moments: VideoMoment[];
  tags: string[];
}

/** A saved restyle for Live mode: a named prompt to switch to while on air. */
export interface LiveLook {
  id: string;
  name: string;
  prompt: string;
  artwork: MockArtwork;
}

export interface LiveDestination {
  id: string;
  platform: "youtube" | "twitch" | "custom";
  label: string;
  /** RTMP ingest URL. */
  url: string;
  /** Last four characters of the stream key; the key itself is never returned. */
  key_hint: string;
  enabled: boolean;
}

export interface LiveDestinationInput {
  platform: LiveDestination["platform"];
  label: string;
  url: string;
  stream_key: string;
}

export interface LiveSession {
  id: string;
  app: string;
  state: "live" | "ended";
  prompt: string;
  destination_ids: string[];
  recording: boolean;
  started_at: string;
  /** Set when the session ended and was recorded. */
  recording_media_id: string | null;
}

export interface LiveSessionInput {
  app: string;
  source: "camera" | "screen";
  prompt: string;
  destination_ids: string[];
  record: boolean;
}

export interface CharacterCall {
  id: string;
  character_slug: string;
  mode: "voice" | "video";
  state: "connected" | "ended";
  started_at: string;
}

/** One reading of a live session's output stream. */
export interface LiveHealth {
  at: string;
  bitrate_kbps: number;
  fps: number;
  dropped_frames: number;
  /** Camera to restyled output. */
  latency_ms: number;
}

/** A way to sign in that an instance can offer. */
export type SignInMethodName = "email" | "passkey" | "google" | "apple" | "discord" | "coinbase" | "wallet";

/**
 * What a client needs to know about an instance before anyone signs in: how it looks, what it serves and
 * how to sign in. Read from the instance config, so there is no engine call behind it. URLs are absolute
 * and theme colours are sRGB hex, so a client that can't read CSS can use them as they are.
 */
export interface InstanceDescription {
  api_version: string;
  name: string;
  logo: {
    /** A square mark, or null to set the name's first letter in type. */
    symbol: string | null;
    /** The full logo, or null to set the name in type. */
    wordmark: string | null;
    /** Draw the marks in the text colour, using only their shape. */
    tint: boolean;
  };
  /** Overrides for colour tokens, per theme, keyed by token name ("primary"). Tokens not listed keep their default. */
  theme: { dark: Record<string, string>; light: Record<string, string> };
  surfaces: { app: boolean; console: boolean; api: boolean; mcp: boolean; mobile: boolean; mobile_console: boolean };
  /** Who pays for what runs here: `owner` is whoever runs the instance, and `merchant` is the people who use it. Absent from an instance of an earlier version. */
  payments_mode?: "owner" | "merchant";
  /** How many credits are a dollar. Every balance and price is held in credits; where `payments_mode` is `owner` they are shown in dollars at this rate. Absent from an instance of an earlier version. */
  credits_per_usd?: number;
  /** The native apps built for this instance. Sign-in returns only to these; an app not listed can't sign in. */
  mobile: {
    ios: { bundle_id: string; minimum_version: string | null } | null;
    android: {
      application_id: string;
      minimum_version: string | null;
      /** What the Android app starts Firebase Cloud Messaging with, to be given an address for alerts. None of it is secret: it ships in every Android app. Null when the instance has none. */
      firebase: InstanceFirebase | null;
    } | null;
  };
  sign_in: { methods: SignInMethodName[]; sign_up: "open" | "invite" | "closed" };
  content: {
    characters: boolean;
    adult_content: boolean;
    /** How many characters a person may make. Absent where there is no limit. */
    character_limit?: number;
  };
  /** Whether the instance has a name or marks of its own, rather than the ones the software comes with. */
  own_brand?: boolean;
  /** Whether everyone who signs in may open the console, rather than only the people who run the instance. */
  console_for_everyone?: boolean;
  home: {
    background_image: string | null;
    background_poster: string | null;
    background_video: string | null;
    /** Draw a live aurora over the background image. */
    aurora: boolean;
  };
}

/** The public values of a Firebase project, as its settings page gives them for one Android app. */
export interface InstanceFirebase {
  project_id: string;
  app_id: string;
  api_key: string;
  sender_id: string;
}

/** The signed-in user, as the account menu shows them. */
/** An account the signed-in person can work in: a workspace, or their own where the provider has no workspaces. */
export interface AccountSummary {
  id: string;
  kind: "personal" | "workspace";
  /** The workspace's name, which is the person's name until they change it. */
  name: string;
  /** Whose money it spends. The instance's own where its owner pays, and in the company's workspace. Absent from an instance of an earlier version. */
  paid_by?: "instance" | "customer";
  /** The person's role in it. They own the one they start in. */
  role: WorkspaceRole;
  credits: number;
  /** Set where the person is a member and isn't told what is left: `credits` is then zero and means nothing. */
  withheld?: true;
  /** What they may still spend this month, where they have a limit of their own. Said only of the workspace they are in. */
  limit_left?: number;
  /** Set for its owner and admins when a tenth or less of what was added is left. */
  low?: true;
  status: "active" | "paused";
  member_count: number;
}

/** An invitation to a workspace, as an app is told of it: what it is for and who sent it, never the link that answers it. */
export interface AccountInvitation {
  id: string;
  workspace_name: string;
  invited_by_name: string;
  role: Exclude<WorkspaceRole, "owner">;
  expires_at: string;
}

/** The accounts a person can work in from an app, which one they are in, and the invitations waiting for them. */
export interface AccountList {
  /** The id of the account every other call acts in. */
  current: string;
  /** The person's own first, then by name. */
  accounts: AccountSummary[];
  invitations: AccountInvitation[];
  /** Whether the provider has workspaces at all. When false everyone has one account and nothing to switch to. */
  workspaces_supported: boolean;
}

/** Someone who runs the instance, for the people who use it to ask. */
export interface InstanceOwner {
  name: string;
  email: string | null;
}

export interface Me {
  id: string;
  name: string;
  email: string | null;
  /** Whether the person runs this instance. An app offers the console from this; the server still decides every request. */
  role: "user" | "operator";
  /** What they may do on the team that runs this instance, as it is now. Null for anyone not on the team. */
  team_role: OperatorRole | null;
  /** The balance of the account they are working in. */
  balance: CreditBalance;
  /** The account they are working in: their own, or a workspace. Everything they see and make is that account's. */
  account: AccountSummary;
}

/** A phone or tablet signed in to the instance with its own revocable session. */
export interface DeviceSession {
  id: string;
  /** The device's own name, as it reported it ("Adam's iPhone"). */
  name: string;
  platform: "ios" | "android";
  created_at: string;
  last_used_at: string;
  /** The session making this request. */
  current: boolean;
}

/** A browser signed in to the instance on the web, with its own session that can be ended from anywhere. */
export interface BrowserSession {
  id: string;
  /** The browser and the system it runs on, as it reported them at sign-in ("Chrome on macOS"). */
  name: string;
  created_at: string;
  last_used_at: string;
  /** The session making this request. */
  current: boolean;
}

/** A way someone can sign in to their account, as the identity provider keeps it. */
export interface HeldSignInMethod {
  kind: "passkey" | "password" | "provider";
  /** The provider's own id for it. Null for an account elsewhere, such as Google's, which has none. */
  id: string | null;
  /** The passkey's name, or the account elsewhere it is ("ada@example.com"). Null when it has none. */
  name: string | null;
  /** Whose account it is, for `provider`: "google". Null otherwise. */
  provider: string | null;
  /** When it was added, or for a password when it was last set. Null when the provider doesn't say. */
  added_at: string | null;
}

/** How someone can sign in. `readable` is false when this instance can't ask its identity provider, and nothing is then listed. */
export interface HeldSignInMethods {
  readable: boolean;
  methods: HeldSignInMethod[];
}

/** An agent someone connected by signing in, which makes things as them until they disconnect it. */
export interface ConnectedAgent {
  id: string;
  /** What the agent calls itself ("Claude Code"). */
  name: string;
  created_at: string;
  last_used_at: string;
  /** The most it may spend in a calendar month (UTC). Null: no limit of its own. */
  limit_credits: number | null;
  /** The most it may spend in a day (UTC). Null: no daily limit. */
  daily_limit_credits: number | null;
  /** What it has made this month counts for this much. */
  spent_credits: number;
  /** What it has made today counts for this much. */
  spent_today_credits: number;
}

/** An app the owner runs beside the instance, trusted to sign people in without asking them first. */
export interface TrustedApp {
  id: string;
  /** The owner's name for it, which people see when they sign in. */
  name: string;
  /** Where its people are sent back to after they sign in, which is how it is known. */
  redirect_uri: string;
  created_at: string;
}

/** A new device session. The token is shown once; the instance keeps only a keyed hash of it. */
export interface DeviceToken {
  token: string;
  device: DeviceSession;
}

/** An operator's phone enrolled for the console: its own session, bound to a key in the phone's secure hardware. */
export interface OperatorDeviceSession {
  id: string;
  /** Whose phone it is. */
  user_id: string;
  user_name: string;
  /** The phone's own name, as it reported it. */
  name: string;
  platform: "ios" | "android";
  created_at: string;
  last_used_at: string;
  /** When the phone last proved a face or fingerprint to open the console. */
  last_unlocked_at: string | null;
  /** When the session ends whatever its use, and the operator signs in again. */
  expires_at: string;
}

/** An operator's phone as the web console lists it: the session, and whether alerts reach it. */
export interface OperatorPhone extends OperatorDeviceSession {
  /** Off, on, or on but Apple or Google has said the phone can no longer be reached. */
  alerts: "off" | "on" | "not_reaching";
  /** When alerts end unless the phone signs in again. Null while they are off. */
  alerts_until: string | null;
  /** The console has idled out on this phone, so it must sign in again; alerts still reach it until they end. */
  signed_out: boolean;
}

/** Something an operator's phone can choose to be told about. The names are the ones Status uses. */
export type OperatorAlertKind = "engine_not_ready" | "jobs_failing" | "jobs_waiting" | "funds_low" | "reports_waiting";

/** What the team can be told by email and through the webhook: the same, and what its agents find, which no phone can show. */
export type TeamAlertKind = OperatorAlertKind | "agent_finding";

/** One of the Alerts page's choices, with the words for its switch. */
export interface TeamAlertChoice {
  kind: TeamAlertKind;
  label: string;
  on: boolean;
}

/** One choice on a phone's Alerts page, with the words for its switch. */
export interface OperatorAlertChoice {
  kind: OperatorAlertKind;
  /** "The engine stops being ready". */
  label: string;
  on: boolean;
}

/** Alerts on one operator's phone: whether the instance can send any, which are on, and until when. */
export interface OperatorAlerts {
  /** Whether this instance can send to this phone's platform at all. */
  offered: boolean;
  /** Off, on, or on but Apple or Google has said the phone can no longer be reached. */
  state: "off" | "on" | "not_reaching";
  kinds: OperatorAlertChoice[];
  /** When alerts end unless the phone signs in again. Null while they are off. */
  until: string | null;
  last_alert_at: string | null;
}

/** A new operator device session. The token is shown once; the instance keeps only a keyed hash of it. */
export interface OperatorDeviceToken {
  token: string;
  device: OperatorDeviceSession;
}

/** A value for the phone's key to sign, once, before it expires. */
export interface OperatorChallenge {
  nonce: string;
  expires_at: string;
}

/** The console is open on this phone until then. */
export interface OperatorUnlock {
  unlocked_until: string;
}

/** What an operator may do in the console. Whether the console opens at all is the session's `operator` role. */
export type OperatorRole = "owner" | "member" | "viewer";

/** One person on the team that runs the instance. */
export interface TeamOperator {
  user_id: string;
  name: string;
  email: string | null;
  role: OperatorRole;
  /**
   * How they came to be on the team: an invitation, added from the users list, the first owner's link from
   * setup, or the identity provider's own operator role, which the console can't change.
   */
  via: "invitation" | "added" | "setup" | "provider";
  /** The owner who invited or added them, by name. Null for the first owner and for someone from the provider. */
  added_by: string | null;
  since: string;
}

/** An invitation to the team that hasn't been used, revoked or run out. Its link is shown once, when it is made. */
export interface OperatorInvitation {
  id: string;
  role: OperatorRole;
  /** The owner who made it, by name. Null once they have left the team. */
  invited_by: string | null;
  created_at: string;
  expires_at: string;
}

/** The team, with the caller's own role in it. */
export interface OperatorTeam {
  role: OperatorRole;
  operators: TeamOperator[];
  invitations: OperatorInvitation[];
}

/** A new invitation, with the one sight of its link. */
export interface NewOperatorInvitation extends OperatorInvitation {
  /** The path to send, relative to the instance's address. */
  path: string;
}

/** An agent on the team that runs the instance. It changes only what an owner lets it. */
export interface TeamAgent {
  id: string;
  /** The owner's name for it. */
  name: string;
  /** Paused: its key is refused until it is resumed. Expired: until it is given a new one. */
  status: "active" | "paused" | "expired";
  /** When its key stops working. Null for one given out before keys ended. */
  key_expires_at: string | null;
  /** What it may do about each kind of change, every kind once. */
  permissions: AgentPermission[];
  /** Who added it, by name. Null for someone no longer on the team. */
  added_by: string | null;
  created_at: string;
  last_used_at: string | null;
  /** The last operation it asked for that an agent may not use. Null when it never has. */
  last_refused: { operation: string; at: string } | null;
}

/** A team agent with the one sight of its key: when it is added, and when its key is replaced. */
export interface NewTeamAgent extends TeamAgent {
  key: string;
}

/** How many days a team agent's key can be made to last. */
export type TeamAgentKeyDays = 30 | 90 | 365;

/** The kinds of change an owner decides about for each agent. */
export type AgentPermissionKind = "models" | "prices" | "accounts" | "credit" | "jobs";

/** What an agent on the team may do about one kind of change. */
export interface AgentPermission {
  kind: AgentPermissionKind;
  /** `asks`: it proposes one and a person approves it. `own`: it makes them itself up to `per_day`, and asks past that. `never`: it can't even propose one. */
  mode: "asks" | "own" | "never";
  /** With `own`, the most in 24 hours: how many changes, or US dollars for credit. Null otherwise. */
  per_day: number | null;
}

/** A job one of the team's agents is looking into. No other agent takes it until then. People are never held up by it. */
export interface AgentJobClaim {
  job_id: string;
  /** The agent's name. */
  agent: string;
  claimed_at: string;
  /** When it lapses by itself. */
  until: string;
}

/** A change that can be proposed: by an agent on the team, or in the console's chat. An agent proposes none that restarts something. */
export type AgentProposalChange = "switch_model_off" | "switch_model_on" | "set_markup" | "suspend_account" | "resume_account" | "add_credit" | "cancel_job" | "restart_program";

/** A change an agent on the team proposes with what it found. A person approves it first, unless an owner let the agent make it itself. */
export interface AgentProposal {
  change: AgentProposalChange;
  /** What it would be made to: a model's name on the network, an account's id, a job's, or one of the instance's programs. */
  target: string;
  /** For `add_credit`, US dollars. For `set_markup`, the multiple. Null for the others. */
  amount: number | null;
  /** The change in the console's own words, to read on from "Night watch wants to": "switch off Text to image". */
  asks: string;
  /** The same once it is made, to read on from "Night watch": "switched off Text to image". */
  did: string;
  /** What approving it means, in one sentence. */
  effect: string;
  /** What became of it. Null while it waits for someone. `made`: the agent made it itself. One nobody answers in 7 days expires. */
  decision: "approved" | "declined" | "expired" | "made" | null;
}

/** Something an agent on the team found wrong and posted for the people on it. The words are the agent's own. */
export interface AgentFinding {
  id: string;
  /** The agent's name when it posted this, or the person's. */
  agent: string;
  /** `person`: someone on the team whose role doesn't allow the change asked for it. */
  by: "agent" | "person";
  /** What is wrong, in one line. */
  title: string;
  /** What it saw, the likely cause and what it would do. Plain text, with line breaks. */
  detail: string;
  created_at: string;
  /** When someone on the team closed it. Null while it is open. */
  closed_at: string | null;
  /** Who closed it, by name. Null while it is open, and for someone no longer on the team. */
  closed_by: string | null;
  /** The change it proposes. Null for one that only tells. Approving or declining it closes the finding. */
  proposal: AgentProposal | null;
}

/** One line of the record of what operators' phones did and were refused. */
export interface OperatorAuditEntry {
  id: string;
  at: string;
  event: "sign_in" | "sign_out" | "unlock" | "change" | "refused" | "revoked" | "alert";
  user_id: string;
  user_name: string;
  device_id: string | null;
  device_name: string | null;
  /** The operation asked for, when there was one. */
  operation: string | null;
  /** What it acted on: a user or report id. */
  target: string | null;
  /** Why it was refused or revoked, or how a change ended. */
  detail: string | null;
}

/** Something that needs the operator, as the Status screen lists it. */
export interface OperatorAttention {
  kind: "engine_not_ready" | "discovery_stale" | "costs_not_synced" | "jobs_failing" | "jobs_waiting" | "funds_low" | "reports_waiting";
  /** The line to show: "3 reports are waiting". */
  message: string;
  count: number | null;
  /** Where to deal with it. */
  opens: "status" | "jobs" | "reports";
}

/** Something that was wrong with the service, and from when to when. */
export interface ServiceAlert {
  id: string;
  /** As in `OperatorAttention`, or that the engine couldn't be reached at all. */
  kind: OperatorAttention["kind"] | "engine_unreachable" | "agent_key_ending";
  /** The line to show, as it was last said. */
  message: string;
  started_at: string;
  /** When it was first seen to be right again. Null while it is wrong. */
  ended_at: string | null;
}

/** What a new account starts with, as the console's Grants page says it on a phone. Choosing it is done on the web. */
export interface NewAccountsStart {
  /** The grant new accounts start from. Null when none is chosen, or the one chosen is no longer on the engine. */
  grant_id: string | null;
  /** One sentence in the console's words, such as "Each new person starts with $5.00 from Launch credits." */
  summary: string;
  /** False where the instance is on sample data, so nothing is given out yet. */
  live: boolean;
}

/** Whether anything is wrong, today's figures and the state of the service, in one answer. */
export interface OperatorStatus {
  checked_at: string;
  /** What the caller may do in the console, so a client shows only the changes their role allows. */
  role: OperatorRole;
  /**
   * Who is asking, as the console's account menu names them: the name and email the sign-in provider gave,
   * and their role in the instance's own words. Null for a caller that isn't a person, such as an operator token.
   */
  operator: { name: string; email: string | null; role_name: string; role_can: string } | null;
  /** Empty when everything is running. */
  attention: OperatorAttention[];
  today: { active_users: number; jobs: number; failed: number; revenue_usd: number; wholesale_usd: number; margin_usd: number; revenue_estimated: boolean };
  service: {
    engine_ready: boolean;
    discovery_fresh: boolean;
    discovery_observed_at: string | null;
    cost_sync_at: string | null;
    cost_sync_error: string | null;
    running_jobs: number;
    /** Jobs waiting for a runner, and how long the oldest has waited, in seconds. */
    queued_jobs: number;
    oldest_queued_s: number | null;
    engine_version: string;
  };
}

/**
 * One row of the agent's model menu: a language model, however many apps serve it. Named by the same rules
 * as the web's menu, so every client lists models the same way.
 */
export interface AgentModelEntry {
  /** The app to send as `agent_model`: the copy with a runner free and the most context. */
  app: string;
  /** Other apps serving the same model. */
  also: string[];
  /** The model's readable name, "Qwen3.8 27B". */
  name: string;
  /** What sets it apart, "128K context". */
  description: string;
  /** No runner is free right now, so a job would queue. */
  busy: boolean;
}

/** Whether the agent has a language model to answer with right now. */
export interface ChatAvailability {
  /** False when no language model is on offer: a message that needs one would be answered with "chat isn't available". */
  available: boolean;
  /** What memory can do right now (`docs/memory.md`). */
  memory: {
    /** Whether memories can be written from a conversation, which takes a language model. */
    extract: boolean;
    /** Whether vectors can be made. Without them a device finds its memories by keyword alone. */
    embeddings: boolean;
  };
}

/** One way of working in a studio medium, resolved against what the network offers right now. */
export interface StudioMode {
  value: string;
  label: string;
  placeholder: string;
  /** The placeholder for clients that can't add this mode's inputs yet. */
  words_placeholder: string;
  /** The capability a draft in this mode runs: one on offer, or the usual one when none is. */
  app: string;
  /** Some compute operator offers it right now; without one, Generate stays off. */
  available: boolean;
  durations: number[] | null;
  /** The inputs the mode takes beside the words. Empty when nothing on offer can take one. */
  inputs: StudioSlot[];
  /** The capability a draft runs once it has an input, when that isn't `app`. Null otherwise. */
  input_app: string | null;
  /** Everything on offer that this mode can run. `app` is the first that needs no input. */
  models: StudioModeModel[];
  /** The mode only makes sense with an input (a source to edit, references to follow). */
  needs_input: boolean;
}

/** One place in a studio mode for an input: what it is for and what it takes. */
export interface StudioSlot {
  role: GenerationInputRole;
  label: string;
  accepts: Array<"image" | "video">;
  /** Generate stays off until this one is filled. */
  required: boolean;
}

/** One model a studio mode can run: what it does, what it is given, and for one that changes a video, how long that may be. */
export interface StudioModeModel {
  app: string;
  name: string;
  description: string;
  inputs: StudioSlot[];
  /** The shortest and longest video it changes. What it makes is as long as that video. Null for one that doesn't change a video, or doesn't say. */
  clip_seconds: { min: number; max: number } | null;
}

/** A studio medium as the interface shows it: its modes, its settings and what its empty stage says. */
export interface StudioMedium {
  kind: MediaKind;
  label: string;
  aspects: Array<"16:9" | "9:16" | "1:1"> | null;
  resolutions: Array<"720p" | "1080p"> | null;
  prompt_limit: number;
  /** How many results one Generate can make at once. */
  max_variants: number;
  modes: StudioMode[];
  empty: { title: string; body: string };
}

/** What one result of a draft would cost. */
export interface Quote {
  credits: number;
  /** The price is an estimate: the capability is charged by the time it takes. */
  approximate: boolean;
  /** Whether the account's balance covers it now. */
  affordable: boolean;
  /** What the person may still spend in this workspace this month, where they have a limit. `affordable` has it in. */
  limit_left?: number;
}

/** The answer to a change that has nothing else to say. */
export interface Done {
  ok: boolean;
}

/** The answer to a delete. */
export interface Deleted {
  deleted: boolean;
}

/** How a discovered app reads in the interface, so every client names it the same way. */
export interface CapabilityLabel {
  app: string;
  /** What it is: "Text to video", or a language model's name. */
  name: string;
  /** How it reads where it did a piece of work, with its model when known: "Text to image · FLUX.2 klein 4B". */
  work: string;
}

/** Someone who made their account through an invitation, by the provider's opaque id. */
export interface PersonInvitationJoin {
  user_id: string;
  joined_at: string;
}

/**
 * A link that lets new people make an ordinary account on an instance that isn't open to everyone. It
 * admits up to `max_uses` people and is shown once, when it is made.
 */
export interface PersonInvitation {
  id: string;
  /** What the operator called it, for their own reference. */
  label: string;
  max_uses: number;
  /** How many people it has admitted. */
  used: number;
  status: "waiting" | "full" | "expired" | "revoked";
  /** The operator who made it, by id. Null when the instance's own API token did. */
  invited_by: string | null;
  created_at: string;
  expires_at: string;
  /** Newest first. */
  joined: PersonInvitationJoin[];
}

/** A new invitation, with the one sight of its link. */
export interface NewPersonInvitation extends PersonInvitation {
  /** The path to send, relative to the instance's address. */
  path: string;
}
