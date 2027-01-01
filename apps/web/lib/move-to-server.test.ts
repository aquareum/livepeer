import { describe, expect, it } from "vitest";

import { domainIn, moveCommands } from "@livepeer/console";

describe("moving to a server", () => {
  it("takes the domain out of what was typed or pasted", () => {
    for (const typed of ["video.acme.com", " https://Video.Acme.com/console?a=1 ", "video.acme.com."]) expect(domainIn(typed)).toBe("video.acme.com");
    expect(domainIn("xn--bcher-kva.example")).toBe("xn--bcher-kva.example");
  });

  it("puts nothing but a domain in a command", () => {
    for (const typed of ["", "acme", "localhost:3000", "a.com; rm -rf /", "$(id).com", "-a.com", "10.0.0.1"]) expect(domainIn(typed)).toBe("video.example.com");
  });

  it("names one file all the way through", () => {
    const { pack, send, open } = moveCommands("video.acme.com", "https://github.com/acme/studio");
    expect(pack).toContain("--out move.livepeer");
    expect(send).toBe("scp move.livepeer root@video.acme.com:/root/");
    expect(open).toContain("&& cd studio &&\nDOMAIN=video.acme.com RESTORE=/root/move.livepeer ");
  });
});
