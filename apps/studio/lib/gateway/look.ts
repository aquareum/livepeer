import type { InstanceDescription, SignInMethodName } from "@livepeer/api-client/types";

import { reach, type Addresses } from "../env";
import { introduced } from "../oauth";
import type { KeptGateway } from "./kept";
import { STUDIO_BRAND } from "../brand";

/** What is at an address, as far as anyone may know before signing in there. Nothing it says about itself is taken on trust. */

export interface FoundGateway extends KeptGateway {
  /** How it signs people in, in the order it likes them. */
  methods: SignInMethodName[];
  /** Whether a new person can sign up without an invitation. */
  open: boolean;
  /** Whether its owner has let this Studio in. */
  allowed: boolean;
}

export type Looked = { found: FoundGateway } | { problem: "none" | "old" };

const METHODS: ReadonlySet<string> = new Set<SignInMethodName>(["email", "passkey", "google", "apple", "discord", "coinbase", "wallet"]);

/** An address of a picture that a page here may show. */
function picture(address: unknown, { instance }: Addresses): string | null {
  if (typeof address !== "string" || !URL.canParse(address, instance)) return null;
  const url = new URL(address, instance);
  return url.protocol === "https:" || url.origin === instance ? url.toString() : null;
}

const colour = (value: unknown): string | null => (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null);

const OURS = "/brand/livepeer-symbol.svg";

/** What a gateway says of itself, less anything that isn't what it should be. */
export function described(at: Addresses, about: Partial<InstanceDescription> | null): Omit<FoundGateway, "allowed"> | null {
  if (!about || typeof about.name !== "string" || !about.name.trim() || !Array.isArray(about.sign_in?.methods)) return null;
  const name = about.name.trim().slice(0, 60);
  const symbol = picture(about.logo?.symbol, at);
  return {
    url: at.instance,
    name,
    // Every instance starts with Livepeer's mark. Under another name it would say the wrong company runs it, so the name's first letter stands in.
    symbol: name !== STUDIO_BRAND.name && symbol?.endsWith(OURS) ? null : symbol,
    tint: about.logo?.tint !== false,
    color: colour(about.theme?.dark?.brand),
    methods: about.sign_in.methods.filter((method) => METHODS.has(method)),
    open: about.sign_in.sign_up === "open",
  };
}

export async function lookAt(at: Addresses): Promise<Looked> {
  const answer = await reach(at, "/api/v1/instance").catch(() => null);
  const about = answer?.ok ? described(at, (await answer.json().catch(() => null)) as Partial<InstanceDescription> | null) : null;
  if (!about) return { problem: "none" };
  const allowed = await introduced(at).catch(() => undefined);
  // One from before it could say whether it lets this Studio in can't be used from here.
  return allowed === undefined ? { problem: "old" } : { found: { ...about, allowed } };
}
