import path from "node:path";

import preset from "../../../packages/config/presets/full.json" with { type: "json" };
import { OWN } from "./addresses.ts";
import { freePort, startServer, type Server } from "./servers.ts";
import type { Where } from "./where.ts";

/** One person's own gateway: nothing is sold, and nobody else makes an account. */
const CONFIG = { ...preset, auth: { ...preset.auth, signUp: "closed" }, payments: { ...preset.payments, mode: "owner" } };

/** Where the window starts. On its own gateway there is nobody to tell apart, so nobody is asked to sign in. */
export const startPage = (where: Where): string => (where === "here" ? `${OWN}/auth/start?method=operator&next=/studio` : `${OWN}/studio`);

export interface Running {
  /** The built servers: `apps/web` and `apps/studio`, as they are in the instance's image. */
  folder: string;
  /** What the window's address leads to. */
  port: number;
  /** Where the gateway keeps its database and files. */
  data: string;
  /** Seal who is signed in: at the gateway, and in Studio. */
  secrets: { gateway: string; studio: string };
  /** What Studio is told when its gateway is somewhere else. */
  elsewhere: Record<string, string>;
  /** The kind of window its pages are in. */
  window: string;
  onEnd: () => void;
}

const studioAt = (folder: string) => path.join(folder, "apps/studio/server.js");

/** Starts Studio for a gateway somewhere else, or the gateway itself with Studio beside it, as `apps/web/start.mjs` has it. */
export async function startGateway(where: Where, { folder, port, data, secrets, elsewhere, window, onEnd }: Running): Promise<Server> {
  const shared = { DESKTOP_WINDOW: window, APP_SECRET: secrets.studio };
  if (where === "elsewhere") return startServer({ name: "Livepeer Studio", file: studioAt(folder), port, asks: "/studio/brand/", env: { ...shared, ...elsewhere, ANY_GATEWAY: "1", APP_URL: OWN }, onEnd });
  const beside = await freePort();
  const starting = [
    startServer({ name: "Livepeer Studio", file: studioAt(folder), port: beside, asks: "/studio/brand/", env: { ...shared, LIVEPEER_INTERNAL_URL: `http://127.0.0.1:${port}` }, onEnd }),
    // On sample data until the payment programs can be in the app too (docs/desktop.md).
    startServer({ name: "Livepeer gateway", file: path.join(folder, "apps/web/start.mjs"), port, asks: "/api/health", env: { DESKTOP_WINDOW: window, MOCK_ONLY: "1", DATA_DIR: data, SESSION_SECRET: secrets.gateway, STUDIO_URL: `http://127.0.0.1:${beside}`, INSTANCE_CONFIG_JSON: JSON.stringify(CONFIG) }, onEnd }),
  ];
  const settled = await Promise.allSettled(starting);
  const running = settled.flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
  const stop = async () => void (await Promise.all(running.map((one) => one.stop())));
  const failed = settled.find((one) => one.status === "rejected");
  if (failed) {
    await stop();
    throw failed.reason;
  }
  return { stop };
}
