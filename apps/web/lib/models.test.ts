import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const listRunners = vi.fn(async (_app: string) => ({ data: [], source: "live" as const }));
vi.mock("./operator/client", () => ({ buildOperatorClient: async () => ({ listRunners }) }));
vi.mock("./instance", () => ({ instance: async () => ({}) }));
vi.mock("./api", () => ({ apiFor: async () => ({ listOfferings: async () => ({ data: [{ app: "warm-a", modes: ["single-shot"] }, { app: "warm-b", modes: ["single-shot"] }], source: "live" }) }) }));

import { describeApps, describeProfile } from "./models";
import { readModels } from "./models-watcher";

describe("what models say about themselves", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    listRunners.mockClear();
  });
  afterEach(() => void vi.useRealTimers());

  it("is read ahead for every app on offer, so a page asks for none", async () => {
    await readModels();
    expect(listRunners.mock.calls.map(([app]) => app)).toEqual(["warm-a", "warm-b"]);
    await describeApps(["warm-a", "warm-b"]);
    expect(listRunners).toHaveBeenCalledTimes(2);
  });

  it("keeps no page waiting once it is a few minutes old, but a job waits for it", async () => {
    await describeProfile("later");
    vi.advanceTimersByTime(10 * 60_000);
    let answer = () => undefined as void;
    listRunners.mockImplementationOnce(() => new Promise((resolve) => (answer = () => resolve({ data: [], source: "live" }))));
    // A page is answered while the newer one is still being read.
    await describeProfile("later", false);
    let made = false;
    const job = describeProfile("later").then(() => (made = true));
    await vi.advanceTimersByTimeAsync(0);
    expect(made).toBe(false);
    answer();
    await job;
    expect(listRunners).toHaveBeenCalledTimes(2);
  });
});
