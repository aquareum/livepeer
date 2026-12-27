import type { HeldSignInMethod } from "./types";

const PROVIDERS: Readonly<Record<string, string>> = { google: "Google", apple: "Apple", discord: "Discord", github: "GitHub", microsoft: "Microsoft" };

/** What a way of signing in is called: "Passkey", "Google", "Password". A provider without a name of ours keeps its own, capitalised. */
export function signInMethodLabel({ kind, provider }: Pick<HeldSignInMethod, "kind" | "provider">): string {
  if (kind === "passkey") return "Passkey";
  if (kind === "password") return "Password";
  const own = provider ?? "";
  return PROVIDERS[own.toLowerCase()] ?? (own ? own.charAt(0).toUpperCase() + own.slice(1) : "Another account");
}

/** Every way someone can sign in, each once, in the order they are held. */
export const signInMethodLabels = (methods: readonly HeldSignInMethod[]): string[] => [...new Set(methods.map(signInMethodLabel))];
