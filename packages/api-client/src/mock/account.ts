import type { ApiKey, CapabilityRun, CreatedApiKey, VerifiedApiKey } from "../types";
import { API_KEY_PREFIX, type PersonApiKey } from "../api-keys";
import { createPreferences, memoryPreferenceStore } from "../preferences";
import { shared, type Owner } from "./shared";

/** A key, whose it is, and the workspace whose credit it spends; null is the personal account. */
interface StoredKey extends ApiKey {
  person: string;
  scope: string | null;
}

/** One list for the process, so a key made on a page is one the API takes. */
const keys = shared("account.keys", (): StoredKey[] => [
  { id: "key_studio_cli", label: "Studio CLI", prefix: "lpi_7Qm2", created_at: "2026-10-02T09:12:00Z", last_used_at: "2026-11-17T18:41:00Z", status: "active", revoked_by: null, created_by: null, scope: null, person: "usr_demo_adam" },
  { id: "key_edit_suite", label: "Edit suite", prefix: "lpi_Wd3k", created_at: "2026-11-30T08:20:00Z", last_used_at: "2026-12-14T16:22:00Z", status: "active", revoked_by: null, created_by: null, scope: null, person: "usr_demo_sam" },
  { id: "key_newsroom", label: "Newsroom captions", prefix: "lpi_hT9b", created_at: "2026-11-12T11:45:00Z", last_used_at: "2026-12-15T06:10:00Z", status: "active", revoked_by: null, created_by: null, scope: null, person: "usr_demo_priya" },
  { id: "key_render_agent", label: "Render agent", prefix: "lpi_c81F", created_at: "2026-10-20T14:30:00Z", last_used_at: "2026-11-16T07:05:00Z", status: "active", revoked_by: null, created_by: null, scope: null, person: "usr_demo_adam" },
  { id: "key_northlight_render", label: "Render queue", prefix: "lpi_Nq4x", created_at: "2026-10-21T10:05:00Z", last_used_at: "2026-11-22T12:54:00Z", status: "active", revoked_by: null, created_by: "Inés Castellanos", scope: "wsp_northlight", person: "usr_demo_ines" },
]);
/** Full keys issued in this process, so the instance API can accept them. A real store keeps only a hash. */
const secrets = shared("account.key-secrets", () => new Map<string, string>());

const listed = ({ scope: _scope, person: _person, ...key }: StoredKey): ApiKey => ({ ...key });

const newest = (some: StoredKey[]): StoredKey[] => [...some].sort((a, b) => b.created_at.localeCompare(a.created_at));

/** The keys of one account, newest first: a workspace's (`scope`), or one person's own. */
export function listStoredKeys(scope: string | null, person: string): ApiKey[] {
  return newest(keys.filter((key) => key.scope === scope && (scope !== null || key.person === person))).map(listed);
}

export function createStoredKey(label: string, owner: Owner | null, person: string): CreatedApiKey {
  const sequence = secrets.size + 1;
  const body = Array.from({ length: 32 }, (_, index) => "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"[(index * 17 + sequence * 31 + label.length * 7) % 55]).join("");
  const key: StoredKey = { id: `key_${Date.now().toString(36)}${sequence}`, label, prefix: `${API_KEY_PREFIX}${body.slice(0, 4)}`, created_at: new Date().toISOString(), last_used_at: null, status: "active", revoked_by: null, created_by: owner?.by ?? null, scope: owner?.scope ?? null, person };
  keys.unshift(key);
  secrets.set(`${API_KEY_PREFIX}${body}`, key.id);
  return { ...listed(key), secret: `${API_KEY_PREFIX}${body}` };
}

/** The active key a bearer token belongs to and the workspace it spends from, or null. */
export function verifyStoredKey(secret: string): VerifiedApiKey | null {
  const key = keys.find((entry) => entry.id === secrets.get(secret));
  return key && key.status === "active" ? { ...listed(key), workspace_id: key.scope, user_id: null } : null;
}

export function revokeStoredKey(id: string, scope: string | null, person: string): ApiKey | null {
  const key = keys.find((entry) => entry.id === id && entry.scope === scope && (scope !== null || entry.person === person));
  if (!key) return null;
  if (key.status !== "revoked") Object.assign(key, { status: "revoked", revoked_by: "owner" });
  return listed(key);
}

/** The personal keys as the operator's console lists them, newest first. */
export function listPeopleStoredKeys(): PersonApiKey[] {
  return newest(keys.filter((key) => key.scope === null)).map((key) => ({ ...listed(key), user_id: key.person }));
}

/** An operator revokes someone's personal key. */
export function revokePersonStoredKey(id: string): PersonApiKey | null {
  const key = keys.find((entry) => entry.id === id && entry.scope === null);
  if (!key) return null;
  if (key.status !== "revoked") Object.assign(key, { status: "revoked", revoked_by: "operator" });
  return { ...listed(key), user_id: key.person };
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
