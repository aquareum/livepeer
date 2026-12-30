import { describe, expect, it } from "vitest";

import { checkAccess, requiredRole } from "./guard";

const future = Math.floor(Date.now() / 1000) + 3600;
const user = { role: "user" as const, expiresAt: future };
const operator = { role: "operator" as const, expiresAt: future };

describe("role guard", () => {
  it("leaves sign-in, the auth flow and the health check public", () => {
    for (const path of ["/sign-in", "/auth/start", "/auth/callback", "/api/health"]) {
      expect(requiredRole(path)).toBeNull();
      expect(checkAccess(path, null)).toBe("allow");
    }
  });

  it("lets an agent read how to connect before anyone has signed in, and nothing under it", () => {
    expect(checkAccess("/skill.md", null)).toBe("allow");
    expect(checkAccess("/skill.md", null, { guests: false })).toBe("allow");
    expect(checkAccess("/skill.md/more", null)).toBe("sign-in");
    expect(checkAccess("/setup.md", null, { guests: false })).toBe("allow");
    expect(checkAccess("/setup-by-hand", null, { guests: false })).toBe("allow");
    for (const path of ["/buy-eth", "/buy-eth/pay", "/buy-eth/done"]) expect(checkAccess(path, null, { guests: false })).toBe("allow");
  });

  it("leaves an app's way in to its own page, which sends someone signed out to sign in", () => {
    expect(checkAccess("/connect/approve", null, { guests: false })).toBe("allow");
    // Letting the hosted Studio in is an owner's, and asks for a sign-in first.
    expect(checkAccess("/connect/studio", null)).toBe("sign-in");
  });

  it("lets anyone read an invitation to the team, and nothing else under it", () => {
    expect(checkAccess("/join/operator/opi_abc", null)).toBe("allow");
    expect(checkAccess("/join/operator/opi_abc", user)).toBe("allow");
    // A workspace's invitation still asks for a sign-in, and a deeper path is no invitation.
    expect(checkAccess("/join/abc", null)).toBe("sign-in");
    // Claiming an instance nobody runs yet asks for a sign-in, and nothing more.
    expect(checkAccess("/setup", null)).toBe("sign-in");
    expect(checkAccess("/setup", user)).toBe("allow");
    expect(checkAccess("/join/operator/opi_abc/more", null)).toBe("sign-in");
  });

  it("lets anyone read an invitation to make an account, and nothing under it", () => {
    expect(requiredRole("/invite/ivt_abc")).toBeNull();
    expect(checkAccess("/invite/ivt_abc", null)).toBe("allow");
    expect(checkAccess("/invite/ivt_abc", user)).toBe("allow");
    expect(checkAccess("/invite", null)).toBe("sign-in");
    expect(checkAccess("/invite/ivt_abc/more", null)).toBe("sign-in");
  });

  it("lets guests look around the product", () => {
    for (const path of ["/developers", "/developers/models", "/developers/models/livepeer/text-to-video", "/developers/playground"]) {
      expect(checkAccess(path, null)).toBe("allow");
    }
  });

  it("shows a guest nothing but the way in where guests may not look around", () => {
    const closed = { guests: false };
    for (const path of ["/developers", "/developers/models", "/developers/models/livepeer/text-to-video", "/developers/playground", "/settings"]) {
      expect(requiredRole(path, closed)).toBe("user");
      expect(checkAccess(path, null, closed)).toBe("sign-in");
      expect(checkAccess(path, user, closed)).toBe("allow");
    }
    for (const path of ["/sign-in", "/auth/start", "/auth/callback", "/api/health", "/join/operator/opi_abc", "/invite/ivt_abc"]) {
      expect(checkAccess(path, null, closed)).toBe("allow");
    }
    expect(checkAccess("/console", null, closed)).toBe("sign-in");
    expect(checkAccess("/console", user, closed)).toBe("forbidden");
    expect(checkAccess("/console", operator, closed)).toBe("allow");
  });

  it("sends signed-out visitors to sign in for account pages", () => {
    for (const path of ["/settings", "/settings/plan", "/console"]) {
      expect(checkAccess(path, null)).toBe("sign-in");
    }
  });

  it("lets users into the app and keeps them out of the console", () => {
    expect(checkAccess("/developers", user)).toBe("allow");
    expect(checkAccess("/console", user)).toBe("forbidden");
    expect(checkAccess("/console/customers/abc", user)).toBe("forbidden");
  });

  it("lets operators into both", () => {
    expect(checkAccess("/console/funding", operator)).toBe("allow");
    expect(checkAccess("/developers", operator)).toBe("allow");
  });

  it("does not treat a lookalike path as the console", () => {
    expect(requiredRole("/operators-guide")).toBe("user");
  });

  it("treats an expired session as signed out", () => {
    expect(checkAccess("/settings", { role: "operator", expiresAt: 1 })).toBe("sign-in");
    expect(checkAccess("/settings", { role: "operator", expiresAt: 100 }, { now: 99_000 })).toBe("allow");
  });
});
