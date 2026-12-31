import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { parts } from "../../../../deploy/images/tags.mjs";
import { emptyDatabase, useTestDatabase } from "../data/testing";
import { forgetAnswers, instanceUpdates, updateDesk } from ".";
import { hear } from "./install";

const COMMIT = "a".repeat(40);
useTestDatabase();

beforeEach(async () => {
  await emptyDatabase();
  forgetAnswers();
  for (const name of ["LIVEPEER_BUNDLE", "UPDATES_HELPER", "UPDATES_TOKEN", "MOCK_ONLY", "APP_COMMIT", "ENGINE_URL", "RAILWAY_GIT_REPO_OWNER", "RAILWAY_GIT_REPO_NAME", "RAILWAY_GIT_BRANCH", "RUNNING_PARTS"]) vi.stubEnv(name, "");
  vi.stubEnv("RELEASE_PARTS", JSON.stringify(parts));
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("an app that Railway builds from main", () => {
  const onRailway = (running?: object) => {
    vi.stubEnv("RAILWAY_GIT_REPO_OWNER", "acme");
    vi.stubEnv("RAILWAY_GIT_REPO_NAME", "video");
    vi.stubEnv("RAILWAY_GIT_BRANCH", "main");
    if (running) vi.stubEnv("RUNNING_PARTS", JSON.stringify(running));
  };

  it("compares what runs with what main asks for, asking nobody", async () => {
    const asked = vi.fn();
    vi.stubGlobal("fetch", asked);
    onRailway(parts);
    expect(await instanceUpdates()).toMatchObject({ by: "github", state: "current", parts: [], follows: true });
    onRailway({ ...parts, engine: "older", payments: "older" });
    expect(await instanceUpdates()).toMatchObject({ state: "ready", parts: ["engine", "payments"], href: "https://github.com/acme/video/actions/workflows/live-update.yml" });
    expect(asked).not.toHaveBeenCalled();
  });

  it("says nothing of a part this instance doesn't have", async () => {
    const { wallet: _wallet, identity: _identity, ...rest } = parts;
    onRailway(rest);
    expect((await instanceUpdates()).state).toBe("current");
  });

  it("doesn't guess before it was told what runs", async () => {
    onRailway();
    expect(await instanceUpdates()).toMatchObject({ by: "github", state: "unknown" });
  });
});

describe("the Compose bundle", () => {
  /** GitHub before the first release, or with one. */
  const github = (status: number, body: object, latest?: string) => {
    forgetAnswers();
    return vi.fn(async (url: string, _init: RequestInit) => (url.endsWith("/releases/latest") ? new Response(JSON.stringify(latest ? { tag_name: latest, html_url: "https://github.com/notes" } : {}), { status: latest ? 200 : 404 }) : new Response(JSON.stringify(body), { status })));
  };
  beforeEach(() => {
    vi.stubEnv("LIVEPEER_BUNDLE", "1");
    vi.stubEnv("APP_COMMIT", COMMIT);
  });

  it("asks GitHub what came after its commit, and gives the command", async () => {
    const asked = github(200, { ahead_by: 3, files: [{ filename: "apps/web/lib/env.ts" }] });
    vi.stubGlobal("fetch", asked);
    expect(await instanceUpdates()).toMatchObject({ by: "command", state: "ready", command: "git pull && ./livepeer upgrade" });
    expect(asked.mock.calls[1]?.[0]).toContain(`/compare/${COMMIT}...main`);
    vi.stubEnv("ENGINE_URL", "http://engine:8080");
    expect((await instanceUpdates()).command).toBe("git pull && ./livepeer upgrade --network");
  });

  it("compares with the newest release once there is one, and installs it only where the helper is", async () => {
    const asked = github(200, { ahead_by: 3 }, "v0.2.0");
    vi.stubGlobal("fetch", asked);
    expect(await instanceUpdates()).toMatchObject({ by: "command", state: "ready", next: "0.2.0", command: "./livepeer update", notes: "https://github.com/notes" });
    expect(asked.mock.calls[1]?.[0]).toContain(`/compare/${COMMIT}...v0.2.0`);
    await instanceUpdates();
    expect(asked).toHaveBeenCalledTimes(2);
    await expect(updateDesk(true).install?.("0.2.0", true)).rejects.toThrow(/isn't answering/);

    vi.stubEnv("UPDATES_HELPER", "1");
    vi.stubEnv("UPDATES_TOKEN", "t".repeat(43));
    await hear({ step: "waiting" }, async () => ({ long: 0, short: 0 }));
    expect(await instanceUpdates()).toMatchObject({ by: "helper", next: "0.2.0" });
    await expect(updateDesk(true).install?.("0.1.9", true)).rejects.toThrow(/newest version/);
    expect(await updateDesk(true).install?.("0.2.0", true)).toMatchObject({ state: "asked", version: "0.2.0" });
    expect(updateDesk(false).install).toBeUndefined();
  });

  it("isn't out of date for a change to what it doesn't run", async () => {
    vi.stubGlobal("fetch", github(200, { ahead_by: 2, files: [{ filename: "docs/brief.md" }, { filename: "README.md" }, { filename: "apps/ios/a.swift" }] }));
    expect((await instanceUpdates()).state).toBe("current");
    vi.stubGlobal("fetch", github(200, { ahead_by: 0, files: [] }));
    expect((await instanceUpdates()).state).toBe("current");
  });

  it("says so when it can't tell", async () => {
    vi.stubGlobal("fetch", github(404, {}));
    expect((await instanceUpdates()).state).toBe("unknown");
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    vi.stubGlobal("fetch", github(403, {}));
    expect((await instanceUpdates()).state).toBe("unreachable");
    const asked = vi.fn();
    vi.stubGlobal("fetch", asked);
    vi.stubEnv("APP_COMMIT", "main");
    expect((await instanceUpdates()).state).toBe("unknown");
    expect(asked).not.toHaveBeenCalled();
  });
});

it("doesn't know about an instance hosted some other way", async () => {
  expect(await instanceUpdates()).toMatchObject({ by: "host", state: "unknown" });
});
