const BROWSERS: ReadonlyArray<[RegExp, string]> = [[/Edg(e|A|iOS)?\//, "Edge"], [/OPR\/|Opera/, "Opera"], [/Firefox\/|FxiOS\//, "Firefox"], [/Chrome\/|CriOS\//, "Chrome"], [/Safari\//, "Safari"]];
const SYSTEMS: ReadonlyArray<[RegExp, string]> = [[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/CrOS/, "ChromeOS"], [/Windows/, "Windows"], [/Mac OS X|Macintosh/, "macOS"], [/Linux/, "Linux"]];

const systemOf = (userAgent: string | null | undefined) => SYSTEMS.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1];

/** What to call an app in the same list, as "Livepeer Studio on macOS". The system is the one its person's browser is on. */
export function appLabel(app: string, userAgent: string | null | undefined): string {
  const system = systemOf(userAgent);
  return system ? `${app} on ${system}` : app;
}

/**
 * What to call a browser in its person's list, from what it says of itself: its name and its system, as
 * "Chrome on macOS". Nothing else of the header is read or kept. The order matters: most browsers also claim
 * to be Safari, and Edge and Opera to be Chrome.
 */
export function browserLabel(userAgent: string | null | undefined): string {
  const browser = BROWSERS.find(([pattern]) => pattern.test(userAgent ?? ""))?.[1];
  const system = systemOf(userAgent);
  return browser && system ? `${browser} on ${system}` : (browser ?? (system ? `A browser on ${system}` : "A browser"));
}
