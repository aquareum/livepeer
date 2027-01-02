import type { ApiKey, CapabilityRun, CreatedApiKey, FirstCall, VerifiedApiKey } from "../types";
import { API_KEY_PREFIX, ApiKeyRefused, KEY_OVERLAP_MS, checkedBounds, tellsMore, type KeyChange, type PersonApiKey } from "../api-keys";
import { checkedRules, heldTo, latestEnd, memoryKeyRulesStore, refuseLooser, type KeyRules } from "../key-rules";
import { createPreferences, memoryPreferenceStore } from "../preferences";
import { memorySpendingStore, spendingOver, type Spending, type SpendingLimits } from "../spending";
import { USUAL_PRICING } from "../provider/types";
import { shared, type Owner } from "./shared";

/** A key, whose it is, and the workspace whose credit it spends; null is the personal account. */
interface StoredKey extends Omit<ApiKey, "spending" | "status" | "ends_by">, SpendingLimits {
  replaced_at?: string;
  person: string;
  scope: string | null;
  status: "active" | "revoked";
}

/** One list for the process, so a key made on a page is one the API takes. */
const keys = shared("account.keys", (): StoredKey[] => [
  { id: "key_studio_cli", label: "Studio CLI", prefix: "lpi_7Qm2", created_at: "2026-10-02T09:12:00Z", last_used_at: "2026-11-17T18:41:00Z", status: "active", revoked_by: null, created_by: null, scope: null, person: "usr_demo_adam", limitCredits: null, dailyLimitCredits: null, expires_at: null, models: null, replaced_until: null, first_call: null },
  { id: "key_edit_suite", label: "Edit suite", prefix: "lpi_Wd3k", created_at: "2026-11-30T08:20:00Z", last_used_at: "2026-12-14T16:22:00Z", status: "active", revoked_by: null, created_by: null, scope: null, person: "usr_demo_sam", limitCredits: null, dailyLimitCredits: null, expires_at: null, models: null, replaced_until: null, first_call: null },
  { id: "key_newsroom", label: "Newsroom captions", prefix: "lpi_hT9b", created_at: "2026-11-12T11:45:00Z", last_used_at: "2026-12-15T06:10:00Z", status: "active", revoked_by: null, created_by: null, scope: null, person: "usr_demo_priya", limitCredits: null, dailyLimitCredits: null, expires_at: null, models: null, replaced_until: null, first_call: null },
  { id: "key_render_agent", label: "Render agent", prefix: "lpi_c81F", created_at: "2026-10-20T14:30:00Z", last_used_at: "2026-11-16T07:05:00Z", status: "active", revoked_by: null, created_by: null, scope: null, person: "usr_demo_adam", limitCredits: 2500, dailyLimitCredits: 500, expires_at: null, models: null, replaced_until: null, first_call: null },
  { id: "key_northlight_render", label: "Render queue", prefix: "lpi_Nq4x", created_at: "2026-10-21T10:05:00Z", last_used_at: "2026-11-22T12:54:00Z", status: "active", revoked_by: null, created_by: "Inés Castellanos", scope: "wsp_northlight", person: "usr_demo_ines", limitCredits: null, dailyLimitCredits: null, expires_at: null, models: null, replaced_until: null, first_call: null },
]);
/** Full keys issued in this process, so the instance API can accept them. A real store keeps only a hash. */
const secrets = shared("account.key-secrets", () => new Map<string, string>());

/** Until when one that was replaced still works. */
const endings = shared("account.key-endings", () => new Map<string, string>());

/** What each has spent, counted as an instance counts it. */
export const storedKeySpending = (): Spending => spendingOver(shared("account.key-spending", () => memorySpendingStore((id) => keys.find((key) => key.id === id) ?? null)), Date.now, async () => (await rules().read()).limitCredits);

/** What everyone's keys are held to here. */
const rules = () => shared("account.key-rules", () => memoryKeyRulesStore());
export const storedKeyRules = async (): Promise<KeyRules> => {
  const { maxDays, limitCredits, models } = await rules().read();
  return { maxDays, limitCredits, models };
};
export async function setStoredKeyRules(asked: KeyRules): Promise<KeyRules> {
  await rules().write(checkedRules(asked, await rules().read(), Date.now()));
  return storedKeyRules();
}

const rate = shared("account.keys-rate", () => ({ creditsPerUsd: USUAL_PRICING.creditsPerUsd }));
/** Keeps the limits on sample keys, and the rules for them, worth the same when a dollar becomes another number of credits. */
export function holdStoredKeysAt(creditsPerUsd: number): void {
  if (creditsPerUsd === rate.creditsPerUsd) return;
  const now = (credits: number | null) => (credits === null ? null : Math.max(1, Math.round((credits * creditsPerUsd) / rate.creditsPerUsd)));
  for (const key of keys) Object.assign(key, { limitCredits: now(key.limitCredits), dailyLimitCredits: now(key.dailyLimitCredits) });
  void rules().read().then((kept) => rules().write({ ...kept, limitCredits: now(kept.limitCredits) }));
  rate.creditsPerUsd = creditsPerUsd;
}
const made = (key: StoredKey) => ({ createdAt: key.created_at, replacedAt: key.replaced_at ?? null });

const passed = (at: string | null): boolean => at !== null && Date.parse(at) <= Date.now();
const listed = async (kept: StoredKey): Promise<ApiKey> => {
  const all = await rules().read();
  const { expiresAt, limitCredits, models } = heldTo({ ...made(kept), expiresAt: kept.expires_at, models: kept.models, limitCredits: kept.limitCredits }, all);
  const { scope: _scope, person: _person, replaced_at: _replaced, limitCredits: _limit, dailyLimitCredits, ...key } = kept;
  return { ...key, expires_at: expiresAt, models, ends_by: latestEnd(made(kept), all), status: key.status === "active" && passed(expiresAt) ? "expired" : key.status, replaced_until: passed(key.replaced_until) ? null : key.replaced_until, spending: { limit_credits: limitCredits, daily_limit_credits: dailyLimitCredits, ...(await storedKeySpending().of([key.id]))(key.id) } };
};

const newest = (some: StoredKey[]): StoredKey[] => [...some].sort((a, b) => b.created_at.localeCompare(a.created_at));

/** The company's workspace, and who has worked in it from the start. */
const COMPANY = { id: "wsp_company", owner: "usr_demo_sam" };
/** A person's own: in no workspace, in the one that is theirs alone, or in the company's, whose shared keys are the console's. */
const isPersonal = (key: StoredKey) => key.scope === null || key.scope === key.person || key.scope === COMPANY.id;
/** Whether a key is listed for someone in an account. The one they start in has the keys they made before there were workspaces. */
const isOf = (key: StoredKey, scope: string | null, person: string): boolean => {
  if (scope === null) return isPersonal(key) && key.person === person;
  if (scope === COMPANY.id) return key.person === person && (key.scope === scope || (key.scope === null && person === COMPANY.owner));
  return key.scope === scope || (key.scope === null && key.person === scope);
};

/** The keys of one account, newest first: a workspace's (`scope`), or one person's own. */
export function listStoredKeys(scope: string | null, person: string): Promise<ApiKey[]> {
  return Promise.all(newest(keys.filter((key) => isOf(key, scope, person))).map(listed));
}

export async function createStoredKey(label: string, owner: Owner | null, person: string, { expiresAt, models, ...limits }: KeyChange = {}): Promise<CreatedApiKey> {
  const bounds = checkedBounds({ expiresAt, models });
  const all = await rules().read();
  refuseLooser({ ...limits, ...bounds }, all, latestEnd({ createdAt: new Date().toISOString(), replacedAt: null }, all));
  const sequence = secrets.size + 1;
  const body = crypto.randomUUID().replaceAll("-", "");
  const key: StoredKey = { id: `key_${Date.now().toString(36)}${sequence}`, label, prefix: `${API_KEY_PREFIX}${body.slice(0, 4)}`, created_at: new Date().toISOString(), last_used_at: null, status: "active", revoked_by: null, created_by: owner?.by ?? null, scope: owner?.scope ?? null, person, limitCredits: null, dailyLimitCredits: null, expires_at: bounds.expiresAt ?? null, models: bounds.models ?? null, replaced_until: null, first_call: null, ...limits };
  keys.unshift(key);
  secrets.set(`${API_KEY_PREFIX}${body}`, key.id);
  return { ...(await listed(key)), secret: `${API_KEY_PREFIX}${body}` };
}

/** Puts a new key in the place of one, which works for another day with `keepOld` and otherwise stops now. */
export async function replaceStoredKey(id: string, scope: string | null, person: string, keepOld: boolean): Promise<CreatedApiKey | null> {
  const key = ownKey(id, scope, person);
  if (!key || key.status === "revoked") return null;
  if (key.expires_at && Date.parse(key.expires_at) <= Date.now()) throw new ApiKeyRefused("ends", "That key has ended. Give it a later end date first, then replace it.");
  const latest = latestEnd(made(key), await rules().read());
  const last = Math.min(Date.now() + KEY_OVERLAP_MS, latest ? Date.parse(latest) : Infinity);
  const until = keepOld && last > Date.now() ? new Date(last).toISOString() : null;
  for (const [secret, held] of secrets) {
    if (held !== id) continue;
    // Only the last one is given the time: one replaced before that is gone.
    if (until && secret.startsWith(key.prefix)) endings.set(secret, until);
    else secrets.delete(secret);
  }
  const body = crypto.randomUUID().replaceAll("-", "");
  Object.assign(key, { prefix: `${API_KEY_PREFIX}${body.slice(0, 4)}`, replaced_until: until, replaced_at: new Date().toISOString() });
  secrets.set(`${API_KEY_PREFIX}${body}`, id);
  return { ...(await listed(key)), secret: `${API_KEY_PREFIX}${body}` };
}

/** The key a bearer token belongs to and the workspace it spends from, or null. One past its end date says so. */
export async function verifyStoredKey(secret: string): Promise<VerifiedApiKey | null> {
  const key = passed(endings.get(secret) ?? null) ? undefined : keys.find((entry) => entry.id === secrets.get(secret));
  return key && key.status === "active" ? { ...(await listed(key)), workspace_id: key.scope, user_id: null } : null;
}

/** Notes what a new key was used for, and when. */
export function noteStoredFirstCall(id: string, call: FirstCall): void {
  const key = keys.find((entry) => entry.id === id);
  if (key && tellsMore(call, key.first_call)) Object.assign(key, { first_call: call, last_used_at: call.at });
}

const ownKey = (id: string, scope: string | null, person: string) => keys.find((entry) => entry.id === id && isOf(entry, scope, person));

export async function changeStoredKey(id: string, scope: string | null, person: string, { expiresAt, models, ...limits }: KeyChange): Promise<ApiKey | null> {
  const bounds = checkedBounds({ expiresAt, models });
  const key = ownKey(id, scope, person);
  if (!key || key.status === "revoked") return null;
  const all = await rules().read();
  refuseLooser({ ...limits, ...bounds }, all, latestEnd(made(key), all));
  return listed(Object.assign(key, limits, bounds.expiresAt === undefined ? {} : { expires_at: bounds.expiresAt }, bounds.models === undefined ? {} : { models: bounds.models }));
}

export async function revokeStoredKey(id: string, scope: string | null, person: string): Promise<ApiKey | null> {
  const key = ownKey(id, scope, person);
  if (!key) return null;
  if (key.status !== "revoked") Object.assign(key, { status: "revoked", revoked_by: "owner" });
  return listed(key);
}

/** The personal keys as the operator's console lists them, newest first. */
export function listPeopleStoredKeys(): Promise<PersonApiKey[]> {
  return Promise.all(newest(keys.filter(isPersonal)).map(async (key) => ({ ...(await listed(key)), user_id: key.person })));
}

/** An operator revokes someone's personal key. */
export async function revokePersonStoredKey(id: string): Promise<PersonApiKey | null> {
  const key = keys.find((entry) => entry.id === id && isPersonal(entry));
  if (!key) return null;
  if (key.status !== "revoked") Object.assign(key, { status: "revoked", revoked_by: "operator" });
  return { ...(await listed(key)), user_id: key.person };
}

/**
 * The mock's preferences: the same rules as an instance that keeps them, over this process's memory. One
 * store for the process, so a change made on a page is what the API answers a phone with.
 */
export const storedPreferences = createPreferences({ store: shared("account.preferences", memoryPreferenceStore) });

const SAMPLE_RESPONSES: Array<[RegExp, unknown]> = [
  [/chat/, { choices: [{ message: { role: "assistant", content: "A slow push works here: start wide on the harbour, end on the lamp." } }], usage: { prompt_tokens: 42, completion_tokens: 19 } }],
  [/understanding/, { summary: "A runner crosses a wet street at night; the camera tracks alongside.", moments: [{ at: 0.0, label: "Runner enters frame" }, { at: 2.4, label: "Neon sign reflection" }, { at: 4.1, label: "Runner exits right" }] }],
  [/transcription/, { text: "We're live in five. What's the show about tonight?", segments: [{ start: 0, end: 2.9, text: "We're live in five." }] }],
  [/transcode|ffmpeg/, { output: { url: "https://media.example.test/out/8f2c.mp4", width: 1280, height: 720, codec: "h264" } }],
];

/** `price` says what a run that took so many seconds is charged, so that a sample costs what it said it would. */
export function runStoredCapability(app: string, request: unknown, price: (seconds: number) => number): Omit<CapabilityRun, "job_id"> {
  const elapsed_ms = 640 + (app.length % 7) * 90;
  const sample = SAMPLE_RESPONSES.find(([pattern]) => pattern.test(app))?.[1] ?? { output: { url: "https://media.example.test/out/3a91.bin" } };
  return { app, request, response: sample, status: 200, elapsed_ms, credits_charged: price(elapsed_ms / 1000), credits_final: true };
}
