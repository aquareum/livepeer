/**
 * What a change answered, for whoever pressed it to wait on. When the server answers by sending the browser to another
 * page, or by asking who is there (`docs/confirm-in-place.md`), Next.js turns that into an error thrown here, which isn't a
 * change that failed, and there is nothing to say of it. This then never settles, and the button stays busy
 * until what it is on is gone. It always goes: another page takes its place, or, on the same page,
 * `PausedChange` starts everything under its dialog afresh (its `key`). So this is only for what is inside `PausedChange` or
 * is left behind by going to another page. What outlives both asks `isLeaving`.
 */
export const answered = <T>(change: Promise<T>): Promise<T> =>
  change.catch((cause: unknown) => (isLeaving(cause) ? new Promise<never>(() => {}) : Promise.reject(cause)));

/**
 * Whether what was thrown is the page being left, and no failure. What outlives the page, as the bell and
 * the chat do, asks this and lets go of its button.
 */
export const isLeaving = (cause: unknown): boolean =>
  typeof cause === "object" && cause !== null && "digest" in cause && typeof cause.digest === "string" && cause.digest.startsWith("NEXT_REDIRECT;");
