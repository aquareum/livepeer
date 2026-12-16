/**
 * An answer with its files' addresses made whole. The web and the apps know which site "/api/media/…" is on; an
 * agent hands the address to a person, who has to be able to open it.
 */
export function withOpenableMedia(value: unknown, origin: string): unknown {
  if (typeof value === "string") return /^\/api\/media\/[\w-]+$/.test(value) ? `${origin}${value}` : value;
  if (Array.isArray(value)) return value.map((entry) => withOpenableMedia(entry, origin));
  if (value === null || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, withOpenableMedia(entry, origin)]));
}
