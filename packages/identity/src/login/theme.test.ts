import { describe, expect, it } from "vitest";

import { resolveMode, tokenOverrides } from "./theme";

describe("the theme a sign-in page uses", () => {
  it("is what the app said on the address, then what an earlier page kept, then dark", () => {
    expect(resolveMode("?client_id=livepeer&ui_theme=light", null)).toBe("light");
    expect(resolveMode("?ui_theme=dark", "light")).toBe("dark");
    expect(resolveMode("?session_code=abc", "light")).toBe("light");
    expect(resolveMode("", null)).toBe("dark");
    expect(resolveMode("?ui_theme=sepia", null)).toBe("dark");
  });
});

describe("an instance's own colours", () => {
  const theme = JSON.stringify({ dark: { primary: "oklch(0.8 0.1 150)", "brand-fill": "#40bf86" }, light: { primary: "#111111" } });

  it("are the overrides for the theme on screen, as CSS variables", () => {
    expect(tokenOverrides(theme, "dark")).toEqual([["--primary", "oklch(0.8 0.1 150)"], ["--brand-fill", "#40bf86"]]);
    expect(tokenOverrides(theme, "light")).toEqual([["--primary", "#111111"]]);
  });

  it("are nothing when there are none, or the value isn't what it should be", () => {
    expect(tokenOverrides("", "dark")).toEqual([]);
    expect(tokenOverrides("not json", "dark")).toEqual([]);
    expect(tokenOverrides(JSON.stringify({ dark: "red" }), "dark")).toEqual([]);
    expect(tokenOverrides(JSON.stringify({ dark: { "Primary Colour": "#fff", primary: 4 } }), "dark")).toEqual([]);
  });

  it("leave out anything that is more than a colour", () => {
    expect(tokenOverrides(JSON.stringify({ dark: { primary: "red; background: url(https://evil.example/x)", border: "#fff" } }), "dark")).toEqual([["--border", "#fff"]]);
    expect(tokenOverrides(JSON.stringify({ dark: { primary: "red}body{display:none" } }), "dark")).toEqual([]);
  });
});
