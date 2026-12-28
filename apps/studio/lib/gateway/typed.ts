import { isIP } from "node:net";

import { onThisComputer } from "./call";

/** What someone put in the box: a gateway's address, or the invitation link they were sent. */
export type Typed =
  | { kind: "gateway"; url: string; invitation: string | null }
  /** On their own computer or network, where only that gateway's own Studio can reach it. */
  | { kind: "here"; url: string }
  | { kind: "nothing" };

const INVITATION = /^\/invite\/([\w-]{8,200})\/?$/;

export function readTyped(text: string, { local }: { local: boolean }): Typed {
  const words = text.trim();
  if (!words || words.length > 500 || /\s/.test(words)) return { kind: "nothing" };
  const near = /^(localhost|127\.|\[)/i.test(words);
  let url: URL;
  try {
    url = new URL(/^https?:\/\//i.test(words) ? words : `${near ? "http" : "https"}://${words}`);
  } catch {
    return { kind: "nothing" };
  }
  if (url.username || url.password) return { kind: "nothing" };
  const own = onThisComputer(url.hostname);
  if (own && local) return { kind: "gateway", url: url.origin, invitation: INVITATION.exec(url.pathname)?.[1] ?? null };
  if (own || isIP(url.hostname.replace(/^\[|\]$/g, "")) !== 0 || /\.(local|lan|internal|home\.arpa)$/.test(url.hostname)) return { kind: "here", url: url.origin };
  if (!url.hostname.includes(".")) return { kind: "nothing" };
  // People type http from habit. A gateway is only ever called over https.
  url.protocol = "https:";
  return { kind: "gateway", url: url.origin, invitation: INVITATION.exec(url.pathname)?.[1] ?? null };
}
