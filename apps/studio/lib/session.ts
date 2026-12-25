import { appSecret, type Addresses } from "./env";
import type { Flow, Tokens } from "./oauth";
import { seal, unseal } from "./seal";

/** Studio keeps nobody's account. Someone's tokens are in their own browser, in a cookie only this server can read. */
export const SESSION_COOKIE = "studio_session";
export const FLOW_COOKIE = "studio_sign_in";

const options = ({ app }: Addresses, maxAge: number) => ({ httpOnly: true, sameSite: "lax", secure: app.startsWith("https:"), path: "/", maxAge }) as const;
/** The instance forgets an app that hasn't been used for 90 days. */
export const sessionOptions = (at: Addresses) => options(at, 90 * 86_400);
export const flowOptions = (at: Addresses) => options(at, 600);

export const sealed = (value: Tokens | Flow): string => seal(value, appSecret());
export const tokensIn = (cookie: string | undefined): Tokens | null => (cookie ? unseal<Tokens>(cookie, appSecret()) : null);
export const flowIn = (cookie: string | undefined): Flow | null => (cookie ? unseal<Flow>(cookie, appSecret()) : null);
