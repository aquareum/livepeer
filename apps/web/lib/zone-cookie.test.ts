import { describe, expect, it } from "vitest";

import { sayZone } from "./zone-cookie";

/** A browser's cookies, as `document.cookie` reads and writes them. */
function jar(holding: Record<string, string> = {}, keeps = true) {
  const held = new Map(Object.entries(holding));
  return {
    get cookie() {
      return [...held].map(([name, value]) => `${name}=${value}`).join("; ");
    },
    set cookie(line: string) {
      const [name = "", value = ""] = (line.split(";")[0] ?? "").split("=");
      if (keeps) held.set(name, value);
    },
  };
}

describe("a browser saying where it is", () => {
  it("has the page counted again once, the first time and after a move", () => {
    const browser = jar({ theme: "dark" });
    expect(sayZone(browser, "Europe/Lisbon", undefined)).toBe(true);
    expect(browser.cookie).toBe("theme=dark; lp_zone=Europe%2FLisbon");
    expect(sayZone(browser, "Europe/Lisbon", "Europe/Lisbon")).toBe(false);
    expect(sayZone(browser, "Asia/Tokyo", "Europe/Lisbon")).toBe(true);
  });

  it("doesn't have it counted again where no cookie is kept", () => {
    expect(sayZone(jar({}, false), "Europe/Lisbon", undefined)).toBe(false);
  });

  it("doesn't ask again for a zone the server didn't take", () => {
    expect(sayZone(jar({ lp_zone: "Mars%2FOlympus" }), "Mars/Olympus", undefined)).toBe(false);
  });
});
