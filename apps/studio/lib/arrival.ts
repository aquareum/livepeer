/** That someone in this tab went to sign in, and from where, so the page they come back to can greet them once. */
export type Arrival = "box" | "connect";

const KEY = "studio:arrival";

export function noteLeaving(from: Arrival): void {
  try {
    sessionStorage.setItem(KEY, from);
  } catch {
    // They come back to the page as it always is.
  }
}

export function takeArrival(): Arrival | null {
  try {
    const from = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    return from === "box" || from === "connect" ? from : null;
  } catch {
    return null;
  }
}
