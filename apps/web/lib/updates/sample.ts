import "server-only";

import type { InstanceUpdates, UpdateDesk, UpdateProgress } from "@livepeer/api-client";

import release from "../../../../release.config.json";

/** What each step of a sample update takes, in seconds from when it was asked for. It leaves the engine running, as most do. */
const STEPS: ReadonlyArray<{ until: number; state: UpdateProgress["state"] }> = [
  { until: 1, state: "asked" },
  { until: 6, state: "building" },
  { until: 9, state: "waiting" },
  { until: 18, state: "installing" },
];
const [major, minor] = release.version.split(".").map(Number);
/** The version after this one, so a release never offers itself on sample data. */
const NEXT = `${major}.${minor! + 1}.0`;
/** Seconds after which it can be tried again. */
const FORGOTTEN = 60;

const held = globalThis as typeof globalThis & { livepeerSampleUpdate?: { version: string; asked: number; wait: boolean } | null };

const progress = (): UpdateProgress | null => {
  const asked = held.livepeerSampleUpdate;
  if (!asked) return null;
  const since = (Date.now() - asked.asked) / 1000;
  if (since > FORGOTTEN) return null;
  const step = (asked.wait ? STEPS : STEPS.filter(({ state }) => state !== "waiting")).find(({ until }) => since < until);
  return { version: asked.version, state: step?.state ?? "done", making: 0, videos_carry_on: step?.state === "waiting" || step?.state === "installing", why: null, at: new Date(asked.asked).toISOString() };
};

const sampleRead = async (): Promise<InstanceUpdates> => {
  const install = progress();
  const done = install?.state === "done";
  return { by: "helper", state: done ? "current" : "ready", parts: [], follows: false, version: done ? NEXT : release.version, ...(done ? {} : { next: NEXT }), notes: `https://github.com/${release.org}/${release.repo}/releases`, install };
};

/** An update on sample data: every step is shown, and nothing is installed. */
export const sampleUpdates: Required<UpdateDesk> = {
  read: sampleRead,
  making: async () => 2,
  install: async (version, wait) => {
    held.livepeerSampleUpdate = { version, asked: Date.now(), wait };
    return progress() as UpdateProgress;
  },
  cancel: async () => {
    const now = progress();
    if (!now || now.state === "installing" || now.state === "done") return null;
    held.livepeerSampleUpdate = null;
    return { ...now, state: "cancelled" };
  },
};
