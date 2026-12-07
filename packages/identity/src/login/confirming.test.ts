import { describe, expect, it } from "vitest";

import { confirmingAs } from "./confirming";

describe("who the sign-in page is asking to confirm", () => {
  it("is the person Keycloak already knows, when it asks them to sign in again", () => {
    expect(confirmingAs({ usernameHidden: true, auth: { showUsername: true, attemptedUsername: " sam@example.test " } })).toBe("sam@example.test");
  });

  it("is nobody on an ordinary sign-in, where the page still asks who they are", () => {
    expect(confirmingAs({})).toBeNull();
    expect(confirmingAs({ usernameHidden: false, auth: { showUsername: true, attemptedUsername: "sam@example.test" } })).toBeNull();
    // An address typed and refused is on the page too, and is no confirmation.
    expect(confirmingAs({ auth: { attemptedUsername: "sam@example.test" } })).toBeNull();
  });

  it("is nobody when Keycloak hides the field without saying whose it is", () => {
    expect(confirmingAs({ usernameHidden: true, auth: { showUsername: true } })).toBeNull();
    expect(confirmingAs({ usernameHidden: true, auth: { showUsername: true, attemptedUsername: "  " } })).toBeNull();
    expect(confirmingAs({ usernameHidden: true, auth: { showUsername: false, attemptedUsername: "sam@example.test" } })).toBeNull();
  });
});
