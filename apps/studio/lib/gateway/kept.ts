import { createHash } from "node:crypto";

import { seal, unseal } from "../seal";

/** What a browser keeps about gateways when people choose their own (`docs/any-gateway.md`). Only this server can read or change it. */

export interface KeptGateway {
  /** Its address, with nothing after the host. */
  url: string;
  name: string;
  symbol: string | null;
  tint: boolean;
  /** Its own colour as #rrggbb, or null when it has none. */
  color: string | null;
}

export interface Kept {
  /** The address in use. */
  current: string;
  /** The ones used in this browser, the latest first. */
  used: KeptGateway[];
}

export const GATEWAYS_COOKIE = "studio_gateways";
/** As many as fit in a cookie, which holds 4 KB. */
const MOST = 6;
/** Longer than any real one. A gateway says these about itself, and they are kept in a cookie. */
const LONGEST = { name: 60, symbol: 200 };

export const keptIn = (cookie: string | undefined, secret: string): Kept | null => (cookie ? unseal<Kept>(cookie, secret) : null);

const fitted = ({ url, name, symbol, tint, color }: KeptGateway): KeptGateway => ({ url, name: name.slice(0, LONGEST.name), symbol: symbol && symbol.length <= LONGEST.symbol ? symbol : null, tint, color });

/** Puts one first and in use. The one unused for longest makes room. */
export const using = (kept: Kept | null, gateway: KeptGateway): Kept => ({ current: gateway.url, used: [fitted(gateway), ...(kept?.used ?? []).filter(({ url }) => url !== gateway.url)].slice(0, MOST) });

/** The addresses that made room, whose sign-ins go with them. */
export const dropped = (before: Kept | null, after: Kept): string[] => (before?.used ?? []).filter(({ url }) => !after.used.some((one) => one.url === url)).map(({ url }) => url);

/** Forgets one. When it was in use the next takes its place, and with none left there is nothing to keep. */
export function without(kept: Kept, url: string): Kept | null {
  const used = kept.used.filter((one) => one.url !== url);
  const [next] = used;
  if (!next) return null;
  return { current: kept.current === url ? next.url : kept.current, used };
}

export const sealedKept = (kept: Kept, secret: string): string => seal(kept, secret);

/** The cookie that holds someone's sign-in at one gateway. Each has its own, so signing out of one leaves the rest. */
export const signInCookieAt = (url: string): string => `studio_session_${createHash("sha256").update(url).digest("hex").slice(0, 12)}`;

/** One cookie's value in a request's header. */
export const cookieIn = (header: string | null, name: string): string | undefined =>
  header?.split(/;\s*/).find((one) => one.startsWith(`${name}=`))?.slice(name.length + 1);

/** A gateway that has never told this browser its name. */
export const nameless = (url: string): KeptGateway => ({ url, name: new URL(url).host, symbol: null, tint: true, color: null });
