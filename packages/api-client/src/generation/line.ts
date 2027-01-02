import { EngineError, openSession, readJob, submitJob, type EngineConfig } from "../live/engine";
import type { MediaStore } from "../media";
import type { GenerationFailureCode } from "../types";
import { createFollower, ended, engineFull, refusedOutright } from "./follow";
import { SESSION_FOR_S, callable, fileAt, opensSession, type HandedInput } from "./session";
import { payerOf, type GenerationRecord, type GenerationStore } from "./store";

/** How many are sent at once. Opening a session takes a few seconds. */
const AT_ONCE = 4;
/** After this many people in a row couldn't have one more made, the engine itself is taken to be full. */
const FULL_AFTER = 8;
/** One that still can't be sent this long after it was asked for is given up. Nothing was charged for it. */
const GIVE_UP_MS = 24 * 60 * 60_000;

export interface LineOptions {
  store: GenerationStore;
  media: Pick<MediaStore, "keepMade" | "urlFor">;
  engineUrl: string;
  /** The key kept for a person, or null when there is none. Used for what that person asked for and nothing else. */
  keyOf: (userId: string) => Promise<string | null>;
  /** Whether new work may start. Asked before each one, since an update may begin at any moment. */
  open: () => Promise<boolean>;
  /** Moves on what was started, after this has answered. */
  background: (work: Promise<void>) => void;
  /** What went wrong, for the server's log. Never holds a key or anyone's words. */
  report?: (message: string) => void;
  now?: () => number;
}

/** The most the engine holds at once, with room for it to be set higher. */
const DRIVEN = 200;
/** One is asked about every second. After this long without, whichever server did it is gone. */
const UNASKED_MS = 10_000;

/**
 * Goes on asking about videos whose server stopped, as `drive` did for each until then. A model lets go of one nobody has
 * asked about for about a minute, so every server looks for them all the time. Two that find the same one do no harm.
 * `driving` holds those this server has taken up. Answers with how many were.
 */
export async function driveUnasked({ store, media, engineUrl, keyOf, background, now = Date.now, driving }: Omit<LineOptions, "open" | "report"> & { driving: Set<string> }): Promise<number> {
  const found = (await store.unaskedSessions(new Date(now()), new Date(now() - UNASKED_MS), DRIVEN)).filter(({ id }) => !driving.has(id));
  for (const record of found) {
    const { id } = record;
    driving.add(id);
    const drive = async (): Promise<void> => {
      try {
        const token = await keyOf(payerOf(record));
        if (token) await createFollower({ engine: { url: engineUrl, token }, store, media, now }).drive(id);
      } finally {
        driving.delete(id);
      }
    };
    background(drive());
  }
  return found.length;
}

/** `later`: this person can't have it made yet. `silent`: the engine didn't answer, so nobody's is worth trying now. */
type Sent = "started" | "ended" | "later" | "silent";

/**
 * Sends what waited in line while an update went in, the first asked for first (`docs/updates.md`). As many are
 * started as the engine takes, and the rest keep their place until the next time. Answers with how many were.
 */
export async function startTheLine({ store, media, engineUrl, keyOf, open, background, report = () => undefined, now = Date.now }: LineOptions): Promise<number> {
  /**
   * The addresses a model reads a request's pictures from, signed again: those made as it was asked for have run out.
   * Each keeps the instance's address it had then. Null when a picture is gone.
   */
  const signedAgain = async (record: GenerationRecord): Promise<HandedInput[] | null> => {
    const inputs = await Promise.all(
      (record.handed ?? []).map(async (handed, at): Promise<HandedInput | null> => {
        const input = record.inputs[at];
        const given = input && input.role !== "reference" ? record.request[input.role] : undefined;
        const id = input?.media_id ?? (given ? fileAt(given) : null);
        if (!id) return handed;
        const signed = await media.urlFor(id, SESSION_FOR_S + 60);
        const url = signed ? callable(new URL(signed, handed.url).href) : null;
        return url ? { ...handed, url: url.href } : null;
      }),
    );
    return inputs.every((input) => input !== null) ? inputs : null;
  };

  const send = async (record: GenerationRecord): Promise<Sent> => {
    const { id, submission } = record;
    const token = await keyOf(payerOf(record));
    const engine: EngineConfig = { url: engineUrl, ...(token ? { token } : {}) };
    const { apply, drive, fail } = createFollower({ engine, store, media, now });
    const giveUp = async (code: GenerationFailureCode): Promise<Sent> => {
      await fail(record, code, false);
      return "ended";
    };
    if (!token) return giveUp("not_available");
    try {
      if (record.handed) {
        const handed = await signedAgain(record);
        if (!handed) return giveUp("failed");
        await store.change(id, { handed });
      }
    } catch (cause) {
      report(`${id}: its pictures couldn't be read (${cause instanceof Error ? cause.name : "unknown error"})`);
      await store.putBackInLine(id);
      return "later";
    }
    try {
      if (!opensSession(submission)) {
        const job = await submitJob(engine, submission);
        await store.change(id, { job_id: job.id, state: job.state === "running" ? "running" : "queued" });
        return "started";
      }
      const { job_id } = await openSession(engine, submission);
      const opened = (await store.change(id, { job_id })) ?? record;
      const job = await readJob(engine, job_id).catch(() => null);
      const latest = job ? await apply(opened, job).catch(() => opened) : opened;
      if (ended(latest)) return "ended";
      background(drive(id));
      return "started";
    } catch (cause) {
      const locked = cause instanceof EngineError && (cause.status === 401 || cause.status === 403);
      if (engineFull(cause) || locked || (cause instanceof EngineError && cause.status === 429)) {
        if (now() - Date.parse(record.created_at) > GIVE_UP_MS) return giveUp("no_capacity");
        await store.putBackInLine(id);
        return "later";
      }
      if (refusedOutright(cause)) return giveUp(cause.status === 402 ? "insufficient_credits" : "failed");
      // The answer was lost, and the job may be there. Whoever follows it sends the same request again, which the engine answers with
      // the job it made.
      if (opensSession(submission)) background(drive(id));
      return "silent";
    }
  };

  let started = 0;
  let refused = 0;
  let stopped = false;
  const later = new Set<string>();
  const lane = async (): Promise<void> => {
    while (!stopped && (await open())) {
      const record = await store.takeFromLine(new Date(now()), { exceptPayers: [...later] });
      if (!record) return;
      const sent = await send(record);
      if (sent === "started") started += 1;
      if (sent === "later") later.add(payerOf(record));
      refused = sent === "later" ? refused + 1 : 0;
      if (sent === "silent" || refused >= FULL_AFTER) stopped = true;
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, lane));
  return started;
}
