import "server-only";

import type { HeldSignInMethod } from "@livepeer/api-client";

import type { SignInChange } from "./types";

/** Shared by the page and the sign-in routes, which the server may load apart. */
const shared = globalThis as typeof globalThis & { livepeerMockSignIn?: Map<string, HeldSignInMethod[]> };
const kept = (shared.livepeerMockSignIn ??= new Map());
const NAMES = ["MacBook Pro", "iPad", "Work laptop"];
const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();

/** The ways the development sign-in's people sign in, kept by this process. */
export function mockSignInMethods(userId: string): HeldSignInMethod[] {
  const had = kept.get(userId);
  if (had) return had;
  // The person who runs the instance has a passkey. Everyone else has only what they typed, or Google.
  const methods: HeldSignInMethod[] =
    userId === "usr_demo_sam"
      ? [{ kind: "passkey", id: "cred_phone", name: "Sam’s iPhone", provider: null, added_at: daysAgo(23) }, { kind: "password", id: "cred_password", name: null, provider: null, added_at: daysAgo(41) }]
      : userId.length % 2
        ? [{ kind: "provider", id: null, name: null, provider: "google", added_at: null }]
        : [{ kind: "password", id: "cred_password", name: null, provider: null, added_at: daysAgo(41) }];
  kept.set(userId, methods);
  return methods;
}

/** Makes a change the way a real provider's pages would. */
export function changeMockSignIn(userId: string, change: SignInChange): void {
  const methods = mockSignInMethods(userId);
  const now = new Date().toISOString();
  if (change.kind === "add_passkey") {
    const passkeys = methods.filter(({ kind }) => kind === "passkey").length;
    kept.set(userId, [{ kind: "passkey", id: `cred_${Date.now().toString(36)}`, name: NAMES[passkeys % NAMES.length] ?? null, provider: null, added_at: now }, ...methods]);
  } else if (change.kind === "remove_passkey") kept.set(userId, methods.filter(({ id }) => id !== change.id));
  else kept.set(userId, methods.map((method) => (method.kind === "password" ? { ...method, added_at: now } : method)));
}
