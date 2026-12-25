import type { Conversation, InstanceDescription, MediaItem, MediaKind, ReportReason } from "@livepeer/api-client/types";
import { cookies } from "next/headers";

import { instanceUrl } from "./env";
import { SESSION_COOKIE, tokensIn } from "./session";

/** The instance's public API, for whoever is signed in. Every call Studio makes is here. */

/** The instance refused, in its own words. */
export class Refused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = "Refused";
    this.status = status;
  }
}

/** Whether a refusal means the person has to sign in again. */
export const signedOut = (cause: unknown): boolean => cause instanceof Refused && cause.status === 401;

/** Someone's access token, or null when nobody is signed in here. */
export const accessToken = async (): Promise<string | null> => tokensIn((await cookies()).get(SESSION_COOKIE)?.value)?.access ?? null;

async function answered<T>(response: Response): Promise<T> {
  const answer = (await response.json().catch(() => null)) as { error?: { message: string } } | null;
  if (response.ok) return answer as T;
  if (!answer?.error) throw new Error(`The instance answered ${response.status}.`);
  throw new Refused(response.status, answer.error.message);
}

async function call<T>(method: "GET" | "POST" | "DELETE", path: string, body?: object): Promise<T> {
  const token = await accessToken();
  if (!token) throw new Refused(401, "Sign in first.");
  return answered(
    await fetch(`${instanceUrl()}/api/v1${path}`, {
      method,
      headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      cache: "no-store",
    }),
  );
}

/** Its name and marks. The same for everyone, and asked for again after five minutes. */
export const instance = async (): Promise<InstanceDescription> => answered(await fetch(`${instanceUrl()}/api/v1/instance`, { next: { revalidate: 300 } }));

export const me = (): Promise<{ name: string; email: string | null }> => call("GET", "/me");

/** The instance gives a file's address without saying which site it is on. */
const whole = (address: string | null): string | null => address && new URL(address, instanceUrl()).toString();

export async function library({ query = "", kind }: { query?: string; kind?: MediaKind } = {}): Promise<MediaItem[]> {
  const asked = new URLSearchParams({ ...(query.trim() ? { query } : {}), ...(kind ? { kind } : {}) });
  const items = await call<MediaItem[]>("GET", `/library${asked.size > 0 ? `?${asked}` : ""}`);
  return items.map((item) => ({ ...item, image: whole(item.image), video: whole(item.video) }));
}

export const remove = async (id: string): Promise<boolean> => (await call<{ deleted: boolean }>("DELETE", `/library/${encodeURIComponent(id)}`)).deleted;

export const report = (id: string, reason: ReportReason, note: string | null): Promise<unknown> => call("POST", `/library/${encodeURIComponent(id)}/report`, { reason, ...(note ? { note } : {}) });

export const ask = (text: string, about: Pick<MediaItem, "id" | "aspect" | "duration_seconds">): Promise<Conversation> =>
  call("POST", "/conversations", { text, attachment_ids: [about.id], aspect: about.aspect, duration_seconds: about.duration_seconds ?? 5 });
