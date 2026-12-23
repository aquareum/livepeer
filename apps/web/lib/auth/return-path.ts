/** Stands for this instance while an address is resolved. Nothing is ever sent to it. */
const HERE = "http://instance.invalid";

/**
 * Where to go after signing in or out, from an address anyone can write into a link: a path on this instance, or the
 * front door for anything else.
 *
 * The address is resolved as a browser would before it is judged. Its first characters aren't enough: a browser reads a
 * backslash as a slash, drops tabs and line breaks, and works out dots, so an address that starts with one slash can
 * still name another site. What is returned is the resolved path, which means the same wherever it is resolved again.
 */
export function returnPath(value: unknown): string {
  if (typeof value !== "string" || !value.startsWith("/") || !URL.canParse(value, HERE)) return "/";
  const { origin, pathname, search, hash } = new URL(value, HERE);
  return origin === HERE && !pathname.startsWith("//") ? `${pathname}${search}${hash}` : "/";
}
