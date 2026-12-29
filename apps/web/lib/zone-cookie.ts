/** Where a browser says which time zone it is in. It holds nothing else, and says nothing about who is reading. */
export const ZONE_COOKIE = "lp_zone";

/**
 * Has a browser say it is in `here`, and answers whether the page should be counted again for it. Not when the browser
 * keeps no cookies, or has said this already and the server went by something else: asking again would change nothing.
 */
export function sayZone(jar: { cookie: string }, here: string, counted: string | undefined): boolean {
  if (!here || here === counted) return false;
  const said = `${ZONE_COOKIE}=${encodeURIComponent(here)}`;
  const kept = () => jar.cookie.split("; ").includes(said);
  if (kept()) return false;
  jar.cookie = `${said};path=/;max-age=31536000;samesite=lax`;
  return kept();
}
