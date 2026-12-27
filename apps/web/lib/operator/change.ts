import "server-only";

import { AsyncLocalStorage } from "node:async_hooks";

import type { ChangeOutcome, ChangeShown, PendingChange } from "@livepeer/console";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { RedirectType, redirect } from "next/navigation";

import { SIGN_IN_AGAIN, signInAgainPath } from "../auth/fresh";
import { getSession } from "../auth/session";
import type { Session } from "../auth/types";
import { operatorAudit } from "../operator-devices";
import { FAILED, recorded, type Ended } from "../operator-devices/recording";
import { passkeyAddress, passkeys } from "../passkeys";
import { pausedChanges } from "./paused-changes";

/**
 * How the console says a change, for the one that is paused while its operator confirms and carried out
 * when they return (`docs/sign-in-keycloak.md`, "Asking again at the moment of a change").
 */
export interface ChangeWords<A extends unknown[], R> {
  /** While it is carried out, and in the dialog that asks its operator to confirm it is them: "Adding $5.00 of credit". */
  doing: string | ((...args: A) => string);
  /** Once it is done: "Credit added." */
  done: string | ((...args: A) => string);
  /**
   * Set for a change that is asked about once more after the confirmation instead of being carried out by
   * itself: one that can't be taken back and reaches past the one thing it was pressed on. Given what the
   * change was asked with, so the question can name what it is about as the first one did.
   */
  again?: (...args: A) => Promise<AskAgain> | AskAgain;
  /** What the change answers with that is shown once and kept nowhere: a new key, an invitation's link. */
  shown?: (result: R) => ChangeShown | null;
  /** What the console's record says was done, where `done` leaves out what matters: "Markup 1.4". Never a secret or anything a customer typed. */
  record?: (...args: A) => string;
}

/** The question a change is asked about once more with. */
export type AskAgain = { title: string; body: string; confirm: string };

interface Change {
  words: ChangeWords<unknown[], unknown>;
  /** Carries it out and writes it in the console's record. */
  run: (...args: unknown[]) => Promise<unknown>;
}

const changes = new Map<string, Change>();
/** Whether the guard refused the change now running because its operator's sign-in is too old. */
const running = new AsyncLocalStorage<{ signInTooOld: boolean }>();

/** The guard's word that it is refusing a change for an old sign-in (`requireOperator`). */
export function noteSignInTooOld(): void {
  const state = running.getStore();
  if (state) state.signInTooOld = true;
}

/**
 * What the record says of a change that has ended: what was done, or that it failed and why. Null for one its
 * operator is being sent to confirm, which is recorded when they return. An error's own words stay in the
 * server's log, since they can say more than the console should.
 */
function entryOf<A extends unknown[], R>(words: ChangeWords<A, R>, args: A, ended: Ended<R>): string | null {
  if (running.getStore()?.signInTooOld) return null;
  if ("thrown" in ended) return `${FAILED}it didn't go through`;
  const refusal = refusalIn(ended.value);
  if (refusal) return `${FAILED}${refusal}`;
  return words.record?.(...args) ?? (typeof words.done === "string" ? words.done : words.done(...args));
}

const NOT_DONE = "That didn't go through. Look at the page before trying again.";

const inConsole = (pathname: string | null | undefined): pathname is string => pathname === "/console" || pathname?.startsWith("/console/") === true;

/** The console page a change was asked from, which is where its operator returns. */
async function askedFrom(): Promise<string> {
  const sent = await headers();
  try {
    const { pathname, search } = new URL(sent.get("referer") ?? "");
    if (inConsole(pathname)) return pathname + search;
  } catch {
    // No page named: the one the request was made to will do.
  }
  const pathname = sent.get("x-pathname");
  return inConsole(pathname) ? pathname : "/console";
}

/**
 * Makes one of the console's changes. Every server action that changes something is made with this, and it
 * is the one place the console deals with a sign-in that is too old: the guard still refuses the change, and
 * here the change is kept as it was asked and its operator confirms it is them: in a dialog on the page they are on
 * when they have a passkey here (`docs/confirm-in-place.md`), else at the sign-in page. Nothing about it travels in
 * the address or is kept in the browser. Each one made is also written in the console's record, with who made it
 * (`docs/team-agents.md`). `name` is the change's own and is never reused.
 */
export function change<A extends unknown[], R>(name: string, words: ChangeWords<A, R>, run: (...args: A) => Promise<R>): (...args: A) => Promise<R> {
  // The development server runs a module again when something it uses is edited, and the newer one counts.
  if (changes.has(name) && process.env.NODE_ENV !== "development") throw new Error(`Two changes are named ${name}`);
  /** What a change is asked with first is what it is made to: an account, a job, a model. */
  const written = (...args: A): Promise<R> =>
    recorded({ audit: operatorAudit, operation: name, target: typeof args[0] === "string" ? args[0] : null, detail: (ended) => entryOf(words, args, ended) }, () => run(...args));
  changes.set(name, { words, run: written } as unknown as Change);
  return async (...args: A): Promise<R> => {
    const state = { signInTooOld: false };
    let answer: { value: R } | { thrown: unknown };
    try {
      answer = { value: await running.run(state, () => written(...args)) };
    } catch (thrown) {
      answer = { thrown };
    }
    if (state.signInTooOld) {
      const session = await getSession();
      if (session) {
        const page = await askedFrom();
        await pausedChanges().pause({ sessionId: session.id, userId: session.userId, name, args, page });
        if (await passkeys().has(session.userId, (await passkeyAddress()).rpId)) {
          // The page they are already on: its layout, read again, finds the change waiting and asks.
          revalidatePath("/console", "layout");
          redirect(page, RedirectType.replace);
        }
        redirect(signInAgainPath(page));
      }
    }
    if ("thrown" in answer) throw answer.thrown;
    return answer.value;
  };
}

/** What a change's own answer says went wrong, when it says so in words. */
function refusalIn(result: unknown): string | null {
  if (result === null) return "That is no longer there. Nothing was changed.";
  if (typeof result !== "object") return null;
  const { ok, error, refused, sent, problem } = result as { ok?: unknown; error?: unknown; refused?: unknown; sent?: unknown; problem?: unknown };
  if (typeof refused === "string") return refused;
  if (sent === false && typeof problem === "string") return `It didn't arrive: ${problem}.`;
  return typeof error === "string" && ok !== true ? error : null;
}

/**
 * Carries out the change this browser's operator has just confirmed, once. Null when there is none: it was
 * already carried out, it waited too long, or it belongs to another session.
 */
export async function finishPausedChange(): Promise<ChangeOutcome | null> {
  const session = await getSession();
  if (!session) return null;
  const paused = await pausedChanges().take(session.id, session.userId);
  if (!paused) return null;
  const made = changes.get(paused.name);
  if (!made) return { ok: false, message: NOT_DONE };
  const state = { signInTooOld: false };
  try {
    const result = await running.run(state, () => made.run(...paused.args));
    const refusal = state.signInTooOld ? SIGN_IN_AGAIN : refusalIn(result);
    if (refusal) return { ok: false, message: refusal };
    const { done, shown } = made.words;
    const show = shown?.(result) ?? null;
    return { ok: true, message: typeof done === "string" ? done : done(...paused.args), ...(show ? { shown: show } : {}) };
  } catch (error) {
    if (state.signInTooOld) return { ok: false, message: SIGN_IN_AGAIN };
    // An error's own words can say more than the page should; the server's log has them.
    console.error(`[console] a confirmed change (${paused.name}) failed: ${error instanceof Error ? error.message : "unknown error"}`);
    return { ok: false, message: NOT_DONE };
  }
}

/** What the console's pages show this session about a change it paused, if anything. */
export async function pendingChange({ id, userId }: Pick<Session, "id" | "userId">): Promise<PendingChange | null> {
  const paused = await pausedChanges().peek(id);
  if (!paused) return null;
  const { state, asked, args, page } = paused;
  if (state !== "waiting" && state !== "confirmed") return { state };
  // Without a passkey they are at the sign-in page, and the console says nothing until they are back.
  if (state === "waiting" && !await passkeys().has(userId, (await passkeyAddress()).rpId)) return null;
  const words = changes.get(paused.name)?.words;
  if (!words) return null;
  const said = { doing: typeof words.doing === "string" ? words.doing : words.doing(...args), again: words.again ? await words.again(...args) : null };
  return state === "waiting" ? { state, asked, elsewhere: signInAgainPath(page), ...said } : { state, ...said };
}
