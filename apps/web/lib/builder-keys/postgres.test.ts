import { schema } from "@livepeer/db";
import { testDatabase } from "@livepeer/db/testing";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { postgresBuilderKeyStore } from "./postgres";

const SECRET = "s".repeat(32);

describe("people's engine keys in Postgres", () => {
  let opened: Awaited<ReturnType<typeof testDatabase>>;
  beforeAll(async () => {
    opened = await testDatabase();
  });
  beforeEach(() => opened.db.delete(schema.builderKeys));
  afterAll(() => opened.close());

  it("keeps one key a person and gives it back", async () => {
    const store = postgresBuilderKeyStore(opened.db, SECRET);
    expect(await store.get("usr_adam")).toBeNull();
    await store.put("usr_adam", { keyId: "key_1", token: "lpk_first_secret" });
    await store.put("usr_sam", { keyId: "key_2", token: "lpk_sam_secret" });
    expect(await store.get("usr_adam")).toEqual({ keyId: "key_1", token: "lpk_first_secret" });

    // A new key takes the old one's place.
    await store.put("usr_adam", { keyId: "key_3", token: "lpk_second_secret" });
    expect(await store.get("usr_adam")).toEqual({ keyId: "key_3", token: "lpk_second_secret" });
    expect(await opened.db.select().from(schema.builderKeys)).toHaveLength(2);

    await store.delete("usr_adam");
    expect(await store.get("usr_adam")).toBeNull();
    expect(await store.get("usr_sam")).toEqual({ keyId: "key_2", token: "lpk_sam_secret" });
  });

  it("never holds a key in the clear, and reads as none once the secret has changed", async () => {
    await postgresBuilderKeyStore(opened.db, SECRET).put("usr_adam", { keyId: "key_1", token: "lpk_first_secret" });
    expect(JSON.stringify(await opened.db.select().from(schema.builderKeys))).not.toContain("lpk_first_secret");
    expect(await postgresBuilderKeyStore(opened.db, "t".repeat(32)).get("usr_adam")).toBeNull();
  });
});
