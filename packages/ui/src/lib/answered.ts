/**
 * What a change answered, for whoever pressed it to wait on. When the server answers by sending the browser to another
 * page, or by asking who is there (`docs/confirm-in-place.md`), Next.js turns that into an error thrown here, which isn't a
 * change that failed. There is nothing to say of one: the page it was pressed on is about to be replaced, so
 * this never settles and the button stays busy until then.
 */
export const answered = <T>(change: Promise<T>): Promise<T> =>
  change.catch((cause: unknown) => (isLeaving(cause) ? new Promise<never>(() => {}) : Promise.reject(cause)));

/**
 * Whether what was thrown is the page being left, and no failure. `answered` is for what is on that page. What outlives it, as
 * the bell and the chat do, asks this and lets go of its button.
 */
export const isLeaving = (cause: unknown): boolean =>
  typeof cause === "object" && cause !== null && "digest" in cause && typeof cause.digest === "string" && cause.digest.startsWith("NEXT_REDIRECT;");
