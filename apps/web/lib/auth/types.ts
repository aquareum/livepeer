export type Role = "user" | "operator";

/**
 * Who is signed in on the web, as the instance keeps it (`lib/browser-sessions`). The cookie holds only the
 * token that finds it, and the builder key never leaves the server.
 */
export interface Session {
  /** The session's own id. Never the token. */
  id: string;
  userId: string;
  name: string;
  email: string | null;
  role: Role;
  /**
   * On whose word the person is an operator: the identity provider's (`claim`), which holds for as long as
   * the session does, or this instance's own team list (`grant`), which is read again on every request.
   * Absent for a user.
   */
  operatorSource?: "claim" | "grant";
  /** Unix seconds of the sign-in itself, as the provider reported it. Null when it didn't say. */
  authenticatedAt?: number | null;
  /** Unix seconds of when they last confirmed it was them with a passkey, inside this session. Not a sign-in. */
  confirmedAt?: number | null;
  /** Unix seconds of when this session began: the end of the sign-in that made it. */
  startedAt: number;
  /** The signed-in user's engine key (lpk_…), sent on their behalf. */
  builderKey: string | null;
  /**
   * The workspace the person is working in, or absent for the one they start in. Only a pointer: membership
   * and role are read from the provider on every request, so a removed member's session opens nothing.
   */
  workspaceId?: string | null;
  /** Unix seconds: when the session ends if it isn't used again. Each use moves it on. */
  expiresAt: number;
}

/** A way to sign in. "operator" exists only for the development provider. */
export type SignInMethod = "email" | "passkey" | "google" | "apple" | "discord" | "coinbase" | "wallet" | "operator";

/** A change someone makes to how they sign in, which only the provider's own pages can carry out. */
export type SignInChange = { kind: "add_passkey" } | { kind: "remove_passkey"; id: string } | { kind: "change_password" };

/** How a change to someone's sign-in ended: made, left, or refused by the provider. `other` is someone else having answered. */
export type SignInChangeEnd = "done" | "cancelled" | "failed" | "other";

export interface Identity {
  userId: string;
  name: string;
  email: string | null;
  role: Role;
}

export interface Exchanged {
  identity: Identity;
  /** Whether the provider has checked that the address is theirs. Many let anyone type one. */
  emailVerified: boolean;
  /** Unix seconds of the sign-in itself (OpenID Connect's `auth_time`), or null when the provider doesn't say. */
  authenticatedAt: number | null;
}

/**
 * An identity provider, shaped on OpenID Connect's authorization-code flow so a hosted provider
 * (for example a white-label login) plugs in without changes to the app.
 */
export interface AuthProvider {
  readonly id: "mock" | "oidc" | "desktop";
  /** Where to send the browser to sign in. `state` comes back on the callback. */
  authorizationUrl(input: {
    redirectUri: string;
    state: string;
    codeVerifier: string;
    /** The method picked on the sign-in screen. None when the provider's own page is where it is picked. */
    method?: SignInMethod;
    /** The email typed on the sign-in screen, for the email method. */
    email?: string;
    /** Ask the person to sign in again now, whatever session the provider already has for this browser. */
    fresh?: boolean;
    /**
     * The signed-in person being asked to confirm it is them, by their email. The provider's page then
     * opens with them already named, and asks only for their password or passkey.
     */
    confirming?: string;
    /** The theme the person is looking at, for a provider whose own pages can follow it. */
    theme?: "light" | "dark";
    /** A change to how the signed-in person signs in, for the provider to make before it sends them back. */
    change?: SignInChange;
    /** The app of the owner's they are signing in to, for a provider whose own pages can say its name. */
    app?: string;
  }): Promise<string>;
  /** Exchanges the callback's code for an identity, and when the provider says the person actually signed in. */
  exchange(input: { code: string; redirectUri: string; codeVerifier: string }): Promise<Exchanged>;
}
