/** Studio's own pages. Everything else a screen links to, such as the console, is the instance's. */
export const isOurs = (href: string): boolean => /^\/studio(?=[/?#]|$)/.test(href);

/** A page here to go back to after signing in, or Home for anything else, so a link can't send someone away. */
export const returnTo = (next: unknown): string => (typeof next === "string" && isOurs(next) && !/[\\\s]|\/\//.test(next) ? next : "/studio");

export const signInHref = (next: string): string => `/studio/sign-in?next=${encodeURIComponent(next)}`;

/** What someone who isn't signed in may look around: Home, Create, the shared characters, an empty library, and how to connect an agent. */
const LOOK_AROUND = [/^\/studio$/, /^\/studio\/create(\/[^/]+)?$/, /^\/studio\/characters$/, /^\/studio\/characters\/(?!new$)[^/]+$/, /^\/studio\/library$/, /^\/studio\/connect$/];
/** The way in and out. */
const DOORS = new Set(["/studio/sign-in", "/studio/callback", "/studio/sign-out", "/studio/signed-out", "/studio/ended"]);

export const needsPerson = (pathname: string): boolean => isOurs(pathname) && !DOORS.has(pathname) && !LOOK_AROUND.some((page) => page.test(pathname));
