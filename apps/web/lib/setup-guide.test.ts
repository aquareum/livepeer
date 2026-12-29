import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import release from "../../../release.config.json";
import { GET as byHand } from "../app/setup-by-hand/route";
import { GET } from "../app/setup.md/route";

const root = path.join(process.cwd(), "../..");

describe("/setup.md", () => {
  it("is the set-up skill, and says where to clone the repository from", async () => {
    const response = await GET();
    const body = await response.text();
    expect(response.headers.get("content-type")).toBe("text/markdown; charset=utf-8");
    expect(body.startsWith("---\nname: set-up-livepeer\n")).toBe(true);
    expect(body).toContain(`The repository is https://github.com/${release.org}/${release.repo}.`);
  });

  it("links to files that are in the repository, and to nothing relative", async () => {
    const links = [...(await (await GET()).text()).matchAll(/\]\(([^)]+)\)/g)].map(([, link]) => link!);
    const files = `https://raw.githubusercontent.com/${release.org}/${release.repo}/main/`;
    expect(links.length).toBeGreaterThan(0);
    for (const link of links) {
      expect(link.startsWith(files), link).toBe(true);
      expect(existsSync(path.join(root, link.slice(files.length))), link).toBe(true);
    }
  });
});

describe("/setup-by-hand", () => {
  it("leads to the guide for a person, which is in the repository", () => {
    const to = byHand().headers.get("location")!;
    const files = `https://github.com/${release.org}/${release.repo}/blob/main/`;
    expect(to.startsWith(files)).toBe(true);
    expect(existsSync(path.join(root, to.slice(files.length)))).toBe(true);
  });
});
