import type { GenerationNotice, KeyNoticeAddress, KeyNoticeStore, NoticeResult, SendNotice } from "../key-notices";
import type { MediaStore } from "../media";
import { createFollower } from "./follow";
import { each } from "./round";
import type { GenerationRecord, GenerationStore } from "./store";

/** How long after each try that failed the next one is made. After the last it is given up. */
export const NOTICE_RETRY_AFTER_MS: readonly number[] = [1, 5, 30, 120, 360].map((minutes) => minutes * 60_000);
/** News older than this isn't told: longer than every try takes, so only what nobody was there to send is dropped. */
const STALE_MS = 24 * 60 * 60_000;
/** How long a notice is left alone once taken: longer than a round goes on starting them, and the last takes to answer. */
const SENDING_MS = 60_000;
const BATCH = 100;
/** How many calls one address is given at once. */
const SENDS_AT_ONCE = 8;
/** One asked about more recently than this is left alone. */
const ASKED_MS = 4_000;
const FOLLOWED = 400;
/** Each can hold a whole video in memory as it is copied. */
const FOLLOWS_AT_ONCE = 8;
const ROUND_MS = 15_000;

interface Round {
  /** What went wrong, for the server's log. Never holds a key, an address or anyone's words. */
  report?: (message: string) => void;
  /** How long a round may go on starting work. */
  budgetMs?: number;
  now?: () => number;
}

export interface FollowAwaitedOptions extends Round {
  store: GenerationStore;
  media: Pick<MediaStore, "keepMade">;
  engineUrl: string;
  /** The engine key kept for an account, or null when there is none. */
  keyOf: (userId: string) => Promise<string | null>;
  /** The accounts whose apps are waiting to be told. */
  accountIds: ReadonlyArray<string>;
}

/** Follows what these accounts have open. Nobody is reading them, since their apps are told instead. */
export async function followAwaited({ store, media, engineUrl, keyOf, accountIds, report = () => undefined, budgetMs = ROUND_MS, now = Date.now }: FollowAwaitedOptions): Promise<void> {
  if (accountIds.length === 0) return;
  const stopAt = now() + budgetMs;
  const open = await store.unattended(new Date(now() - ASKED_MS), FOLLOWED, accountIds);
  const keys = new Map<string, Promise<string | null>>();
  const follow = async (record: GenerationRecord): Promise<void> => {
    const key = keys.get(record.user_id) ?? keyOf(record.user_id);
    keys.set(record.user_id, key);
    const token = await key;
    // With no key there is nothing to ask with. The slower round gives it up in time (`round.ts`).
    if (token) await createFollower({ engine: { url: engineUrl, token }, store, media, now }).follow(record);
  };
  await each(open, () => now() >= stopAt, follow, report, FOLLOWS_AT_ONCE);
}

export interface SendNoticesOptions extends Round {
  store: Pick<GenerationStore, "takeNotices" | "noticed">;
  notices: Pick<KeyNoticeStore, "noted">;
  addresses: ReadonlyArray<KeyNoticeAddress>;
  send: SendNotice;
}

const noticeOf = (record: GenerationRecord, at: string): GenerationNotice => {
  const state = record.state === "succeeded" ? "succeeded" : "failed";
  return { type: `generation.${state}`, timestamp: record.ended_at ?? at, data: { id: record.id, state, media_id: record.media_id, failure_code: record.failure_code } };
};

/**
 * Tells each app of what has ended. Every address is served beside the others, so one that is slow or down holds up
 * only its own. A notice is written down before it is sent, so an instance that stops half way sends it again.
 */
export async function sendNotices({ store, notices, addresses, send, report = () => undefined, budgetMs = ROUND_MS, now = Date.now }: SendNoticesOptions): Promise<void> {
  const stopAt = now() + budgetMs;
  const late = (): boolean => now() >= stopAt;
  const iso = (ms: number): string => new Date(ms).toISOString();

  const tell = async (address: KeyNoticeAddress): Promise<void> => {
    for (let taken = BATCH; taken === BATCH && !late(); ) {
      const due = await store.takeNotices(address.accountId, { now: new Date(now()), until: new Date(now() + SENDING_MS), endedSince: new Date(now() - STALE_MS), limit: BATCH });
      taken = due.length;
      let last: NoticeResult | null = null;
      const one = async (record: GenerationRecord): Promise<void> => {
        const result = await send(address, `msg_${record.id}`, noticeOf(record, iso(now()))).catch((): NoticeResult => ({ sent: false, problem: "the server couldn't be reached" }));
        last = result;
        const wait = result.sent ? undefined : NOTICE_RETRY_AFTER_MS[record.notice_failures];
        await store.noticed(record.id, { notice_at: wait === undefined ? null : iso(now() + wait), notice_failures: record.notice_failures + (result.sent ? 0 : 1) });
      };
      await each(due, late, one, report, SENDS_AT_ONCE);
      const ended = last as NoticeResult | null;
      if (ended) await notices.noted(address.keyId, iso(now()), ended.sent ? null : ended.problem);
    }
  };
  await Promise.all(addresses.map((address) => tell(address).catch((cause: unknown) => report(`notices of ${address.keyId}: ${cause instanceof Error ? cause.name : "unknown error"}`))));
}
