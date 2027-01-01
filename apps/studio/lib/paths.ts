/** Studio's own pages. Everything else a screen links to, such as the console, is the instance's. */
export const isOurs = (href: string): boolean => /^\/studio(?=[/?#]|$)/.test(href);

/** A page here to go back to after signing in, or Home for anything else, so a link can't send someone away. */
export const returnTo = (next: unknown): string => (typeof next === "string" && isOurs(next) && !/[\\\s]|\/\//.test(next) ? next : "/studio");

export const signInHref = (next: string): string => `/studio/sign-in?next=${encodeURIComponent(next)}`;

/** Home, with the box already asking. `next` is where they were. */
export const signInOnHomeHref = (next: string): string => `/studio?${new URLSearchParams({ "sign-in": next })}`;

/** Where someone chooses a gateway. `to` is one to fill in, and `notice` why they were sent here. */
export const gatewayHref = (to?: string, notice?: GatewayNotice): string => {
  const search = new URLSearchParams({ ...(to ? { to } : {}), ...(notice ? { notice } : {}) });
  return `/studio/gateway${search.size > 0 ? `?${search}` : ""}`;
};
/** Why someone is back without being signed in: they need an invitation, or the gateway's owner hasn't let this Studio in. */
export type GatewayNotice = "invitation" | "not-allowed";

/** What someone who isn't signed in may look around: Home, Create, the shared characters, an empty library, and how to connect an agent. */
const LOOK_AROUND = [/^\/studio$/, /^\/studio\/create(\/[^/]+)?$/, /^\/studio\/characters$/, /^\/studio\/characters\/(?!new$)[^/]+$/, /^\/studio\/library$/, /^\/studio\/connect$/, /^\/studio\/api(\/playground|\/models(\/.+)?)?$/, /^\/studio\/gateway$/];
/** The way in and out. */
const DOORS = new Set(["/studio/sign-in", "/studio/callback", "/studio/sign-out", "/studio/signed-out", "/studio/ended"]);

export const needsPerson = (pathname: string): boolean => isOurs(pathname) && !DOORS.has(pathname) && !LOOK_AROUND.some((page) => page.test(pathname));

/** A key to make or replace, from an address: "new", or the id of one. */
export const errandIn = (said: unknown): string | null => (typeof said === "string" && /^[\w-]{1,64}$/.test(said) ? said : null);
export type ConfirmNotice = "failed" | "someone-else";
/** The API page once someone is back from confirming it is them: with the key they were after, or why there can't be one yet. */
export const confirmedHref = ({ for: errand = null, notice }: { for?: string | null; notice?: ConfirmNotice }): string => {
  const search = new URLSearchParams({ ...(errand ? { key: errand } : {}), ...(notice ? { notice } : {}) });
  return `/studio/api${search.size > 0 ? `?${search}` : ""}`;
};
