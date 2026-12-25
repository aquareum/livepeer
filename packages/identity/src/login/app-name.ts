/**
 * The app someone is signing in to, when it is one the instance's owner runs beside it. The instance says so when it
 * sends them here (`ui_app` on the address), and that is kept for the pages after the first, as the theme is.
 *
 * Anyone can write an address, so this is only ever shown as a name. A sign-in begun by a link someone else wrote ends
 * at the instance, which refuses it.
 */
const KEY = "livepeer-app";
const LONGEST = 60;

/** `stored` is what an earlier page kept. A new sign-in, which names its client, starts over. */
export function resolveApp(search: string, stored: string | null): string {
  const params = new URLSearchParams(search);
  const asked = params.get("ui_app") ?? (params.has("client_id") && params.has("redirect_uri") ? "" : (stored ?? ""));
  const name = asked.replace(/[\p{C}\p{Zl}\p{Zp}]/gu, "").trim();
  return name.length > LONGEST ? "" : name;
}

export function appName(): string {
  try {
    const name = resolveApp(window.location.search, sessionStorage.getItem(KEY));
    sessionStorage.setItem(KEY, name);
    return name;
  } catch {
    // No storage: each page goes by its own address.
    return resolveApp(window.location.search, null);
  }
}
