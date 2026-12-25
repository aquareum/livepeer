/** The mail server the instance sends through, and the address it sends from. */
export interface SmtpSettings {
  host: string;
  port: number;
  /** Null for a server that takes mail from the instance's address without a sign-in. */
  signIn: { user: string; password: string } | null;
  from: string;
}

/** An address and nothing else: no name, no list, no line break that could add a header. */
const ADDRESS = /^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/;

/** Whether something is one plain email address. */
export const isAddress = (value: unknown): value is string => typeof value === "string" && value.length <= 254 && ADDRESS.test(value);

/** The port mail services take a signed-in sender on. */
const USUAL_PORT = 587;

/**
 * The mail server as the environment names it. Null when nothing is set, which is fine: email is optional.
 * Half set, or set to something unusable, says which part. A problem never repeats a value.
 */
export function readSmtp(env: (name: string) => string | undefined): { ok: true; value: SmtpSettings } | { ok: false; problem: string } | null {
  const [host, port, user, password, from] = ["SMTP_HOST", "SMTP_PORT", "SMTP_USERNAME", "SMTP_PASSWORD", "EMAIL_FROM"].map((name) => env(name)?.trim() || undefined);
  if (!host && !port && !user && !password && !from) return null;
  const missing = [!host && "SMTP_HOST", !from && "EMAIL_FROM", user && !password && "SMTP_PASSWORD", password && !user && "SMTP_USERNAME"].filter(Boolean);
  if (missing.length > 0) return { ok: false, problem: `${missing.join(" and ")} missing` };
  if (!/^[A-Za-z0-9.:-]+$/.test(host!) || host!.includes("://")) return { ok: false, problem: "SMTP_HOST isn't a host name" };
  const number = port === undefined ? USUAL_PORT : Number(port);
  if (!Number.isInteger(number) || number < 1 || number > 65_535) return { ok: false, problem: "SMTP_PORT isn't a port" };
  if (!isAddress(from)) return { ok: false, problem: "EMAIL_FROM isn't an email address" };
  return { ok: true, value: { host: host!, port: number, signIn: user && password ? { user, password } : null, from } };
}
