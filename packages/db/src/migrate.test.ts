import { describe, expect, it } from "vitest";

import { ensureDatabase, isDatabaseName } from "./migrate";

describe("the name of a database made beside the app's", () => {
  it("is lower-case letters, digits and underscores", () => {
    expect(isDatabaseName("keycloak")).toBe(true);
    expect(isDatabaseName("identity_2")).toBe(true);
  });

  it("is nothing that would be more than a name in a statement", () => {
    for (const name of ["", "Keycloak", "key cloak", "keycloak;drop database livepeer", 'key"cloak', "2keycloak", "a".repeat(64)]) expect(isDatabaseName(name)).toBe(false);
  });

  it("is refused before any server is asked", async () => {
    await expect(ensureDatabase({ url: "postgres://nobody@127.0.0.1:1/none", name: "keycloak; drop database livepeer" })).rejects.toThrow("is not a database name");
  });
});
