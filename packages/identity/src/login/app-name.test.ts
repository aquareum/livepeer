import { describe, expect, it } from "vitest";

import { resolveApp } from "./app-name";

describe("the app a sign-in page names", () => {
  it("is what the instance said, and is kept until another sign-in begins", () => {
    expect(resolveApp("?client_id=livepeer&redirect_uri=x&ui_app=Livepeer+Studio", null)).toBe("Livepeer Studio");
    // Keycloak's own addresses carry a client id too, but no address to return to.
    expect(resolveApp("?client_id=livepeer&session_code=abc", "Livepeer Studio")).toBe("Livepeer Studio");
    expect(resolveApp("?client_id=livepeer&redirect_uri=x", "Livepeer Studio")).toBe("");
    expect(resolveApp("", null)).toBe("");
  });

  it("is nothing when it is longer than a name can be", () => {
    expect(resolveApp(`?ui_app=${"a".repeat(61)}`, null)).toBe("");
    expect(resolveApp("?ui_app=Stu%0Adio", null)).toBe("Studio");
  });
});
