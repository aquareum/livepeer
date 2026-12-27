import { describe, expect, it } from "vitest";

import { signInMethodLabel, signInMethodLabels } from "./sign-in-methods";
import type { HeldSignInMethod } from "./types";

const method = (kind: HeldSignInMethod["kind"], provider: string | null = null): HeldSignInMethod => ({ kind, provider, id: null, name: null, added_at: null });

describe("what a way of signing in is called", () => {
  it("uses a provider's own spelling, and the realm's name for one it doesn't know", () => {
    expect(signInMethodLabel(method("provider", "github"))).toBe("GitHub");
    expect(signInMethodLabel(method("provider", "acme"))).toBe("Acme");
    expect(signInMethodLabel(method("provider"))).toBe("Another account");
  });

  it("names two passkeys once", () => {
    expect(signInMethodLabels([method("passkey"), method("passkey"), method("password")])).toEqual(["Passkey", "Password"]);
  });
});
