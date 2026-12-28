import { appSecret, type Addresses } from "./env";
import { signInCookieAt } from "./gateway/kept";
import type { Flow, Tokens } from "./oauth";
import { seal, unseal } from "./seal";

/** Studio keeps nobody's account. Someone's tokens are in their own browser, in a cookie only this server can read. */
export const SESSION_COOKIE = "studio_session";
export const FLOW_COOKIE = "studio_sign_in";
/** The gateway that has just turned someone away, so its page may be asked about it without a press. */
export const TURNED_AWAY_COOKIE = "studio_turned_away";

/** Where the sign-in is kept. When people choose the gateway there is one for each. */
export const sessionCookie = ({ instance, chosen }: Addresses): string => (chosen ? signInCookieAt(instance) : SESSION_COOKIE);

const options = ({ app }: Pick<Addresses, "app">, maxAge: number) => ({ httpOnly: true, sameSite: "lax", secure: app.startsWith("https:"), path: "/", maxAge }) as const;
/** The instance forgets an app that hasn't been used for 90 days. */
export const sessionOptions = (at: Pick<Addresses, "app">) => options(at, 90 * 86_400);
export const flowOptions = (at: Pick<Addresses, "app">) => options(at, 600);
/** Gateways are remembered for as long as a browser keeps a cookie. */
export const gatewaysOptions = (at: Pick<Addresses, "app">) => options(at, 400 * 86_400);

type Jar = { get(name: string): { value: string } | undefined };

/** Tokens are sealed with the address they are for, so they can't be sent to another. */
export const sealedTokens = (at: Addresses, tokens: Tokens): string => seal({ ...tokens, instance: at.instance }, appSecret());
export function tokensAt(at: Addresses, jar: Jar): Tokens | null {
  const cookie = jar.get(sessionCookie(at))?.value;
  const found = cookie ? unseal<Tokens & { instance?: string }>(cookie, appSecret()) : null;
  // One sealed before they said where they are for is this Studio's only instance's.
  return found && (found.instance === at.instance || (!at.chosen && found.instance === undefined)) ? found : null;
}

export const sealedTurnedAway = (url: string): string => seal({ turnedAway: url }, appSecret());
export const turnedAwayFrom = (jar: Jar): string | null => {
  const cookie = jar.get(TURNED_AWAY_COOKIE)?.value;
  return (cookie && unseal<{ turnedAway?: string }>(cookie, appSecret())?.turnedAway) || null;
};

export const sealedFlow = (flow: Flow): string => seal(flow, appSecret());
export const flowIn = (cookie: string | undefined): Flow | null => (cookie ? unseal<Flow>(cookie, appSecret()) : null);
