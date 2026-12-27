import { describe, expect, it } from "vitest";

import { browserLabel } from "./browser-label";

const CHROME_MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36";
const SAFARI_IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Mobile/15E148 Safari/604.1";

describe("what a browser is called in its person's list", () => {
  it("is its name and its system, and nothing else it said", () => {
    expect(browserLabel(CHROME_MAC)).toBe("Chrome on macOS");
    expect(browserLabel(SAFARI_IPHONE)).toBe("Safari on iPhone");
    expect(browserLabel("Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.1 Safari/605.1.15")).toBe("Safari on macOS");
    expect(browserLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Safari/537.36 Edg/142.0.0.0")).toBe("Edge on Windows");
    expect(browserLabel("Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0")).toBe("Firefox on Linux");
    expect(browserLabel("Mozilla/5.0 (Linux; Android 16; Pixel 10) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/142.0.0.0 Mobile Safari/537.36")).toBe("Chrome on Android");
    expect(browserLabel("Mozilla/5.0 (iPad; CPU OS 19_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/142.0.0.0 Mobile/15E148 Safari/604.1")).toBe("Chrome on iPad");
  });

  it("is plain where the browser says little or nothing", () => {
    expect(browserLabel(null)).toBe("A browser");
    expect(browserLabel("")).toBe("A browser");
    expect(browserLabel("curl/8.7.1")).toBe("A browser");
    expect(browserLabel("SomeAgent/1.0 (Windows NT 10.0)")).toBe("A browser on Windows");
  });
});
