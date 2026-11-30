/** What adding money answers: what it was added to, or why it wasn't. */
export type AddMoneyResult<T = void> = { ok: true; value: T } | { ok: false; error: string };

/** What an operator is told when nobody knows whether money was added. */
export const UNCONFIRMED_ADDITION = "This isn't confirmed yet and may have gone through. Try the same amount again in a moment. It won't be added twice.";
