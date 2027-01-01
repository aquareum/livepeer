import { chmodSync, createWriteStream, existsSync, writeFileSync } from "node:fs";
import { userInfo } from "node:os";
import path from "node:path";

import { cannotRun, startOwn, walletCopy, type OwnGateway, type RunScript } from "@livepeer/network";
import { dialog, utilityProcess, type BrowserWindow } from "electron";

import preset from "../../../packages/config/presets/full.json" with { type: "json" };
import { OWN } from "./addresses.ts";
import { freePort, startServer, type Server } from "./servers.ts";
import type { Where } from "./where.ts";

/** One person's own gateway: nothing is sold, and nobody else makes an account. */
const CONFIG = { ...preset, auth: { ...preset.auth, signUp: "closed" }, payments: { ...preset.payments, mode: "owner" } };

/** Where the window starts. On its own gateway there is nobody to tell apart, so nobody is asked to sign in. */
export const startPage = (where: Where): string => (where === "elsewhere" ? `${OWN}/studio` : `${OWN}/auth/start?${where === "sample" ? "method=operator&" : ""}next=/studio`);

/** Whether the programs that find GPUs and pay them are in this app, and run on this computer. */
export const canBeReal = (programs: string): boolean => cannotRun() === null && existsSync(path.join(programs, "programs/built.json"));

export interface Running {
  /** The built servers: `apps/web` and `apps/studio`, as they are in the instance's image. */
  folder: string;
  /** The programs that find GPUs and pay them, with their settings (`packages/network`). */
  programs: string;
  /** What the window's address leads to. */
  port: number;
  /** What a window sends to show that it is this app's. */
  key: string;
  /** Where the gateway keeps its database and files, and the programs the wallet. */
  data: string;
  /** Seal who is signed in: at the gateway, and in Studio. */
  secrets: { gateway: string; studio: string };
  /** What Studio is told when its gateway is somewhere else. */
  elsewhere: Record<string, string>;
  /** Stops what is starting. */
  signal: AbortSignal;
  /** The kind of window its pages are in. */
  window: string;
  onEnd: () => void;
}

const studioAt = (folder: string) => path.join(folder, "apps/studio/server.js");

/** The app is no Node that can be started again (its fuses say so), so Electron runs a script of ours. */
const runScript: RunScript = (script, args, { cwd, env, log }) => {
  const child = utilityProcess.fork(script, args, { ...(cwd ? { cwd: String(cwd) } : {}), ...(env ? { env } : {}), stdio: "pipe", serviceName: "Livepeer wallet" });
  const said = createWriteStream(log, { flags: "a", mode: 0o600 });
  for (const stream of [child.stdout, child.stderr]) stream?.pipe(said, { end: false });
  child.once("exit", () => said.end());
  return child as unknown as ReturnType<RunScript>;
};

/** Starts Studio for a gateway somewhere else, or the gateway itself with Studio beside it, as `apps/web/start.mjs` has it. */
export async function startGateway(where: Where, { folder, programs, port, key, data, secrets, elsewhere, window, signal, onEnd }: Running): Promise<Server> {
  const shared = { DESKTOP_WINDOW: window, APP_SECRET: secrets.studio };
  if (where === "elsewhere") return startServer({ name: "Livepeer Studio", file: studioAt(folder), port, asks: "/studio/brand/", env: { ...shared, ...elsewhere, DESKTOP_KEY: key, ANY_GATEWAY: "1", APP_URL: OWN }, onEnd });
  let network: OwnGateway | null = null;
  if (where === "real") {
    network = await startOwn({ dir: data, folder: path.join(programs, "programs"), files: { config: path.join(programs, "config"), setAside: path.join(programs, "set-aside.mjs") }, port: await freePort(), instance: `http://127.0.0.1:${port}`, name: CONFIG.name, signal, runScript });
  }
  const config = { ...CONFIG, payments: { ...CONFIG.payments, provider: network ? "batteries" : CONFIG.payments.provider } };
  const beside = await freePort();
  const starting = [
    startServer({ name: "Livepeer Studio", file: studioAt(folder), port: beside, asks: "/studio/brand/", env: { ...shared, LIVEPEER_INTERNAL_URL: `http://127.0.0.1:${port}` }, onEnd }),
    startServer({
      name: "Livepeer gateway",
      file: path.join(folder, "apps/web/start.mjs"),
      port,
      asks: "/api/health",
      env: {
        ...(network ? { ...network.env, DESKTOP_PERSON: userInfo().username } : { MOCK_ONLY: "1" }),
        DESKTOP_WINDOW: window,
        DESKTOP_KEY: key,
        DATA_DIR: network ? path.join(data, "instance") : data,
        SESSION_SECRET: secrets.gateway,
        STUDIO_URL: `http://127.0.0.1:${beside}`,
        INSTANCE_CONFIG_JSON: JSON.stringify(config),
      },
      onEnd,
    }),
  ];
  const settled = await Promise.allSettled(starting);
  const running = settled.flatMap((one) => (one.status === "fulfilled" ? [one.value] : []));
  let stopping = false;
  const stop = async () => {
    stopping = true;
    await Promise.all(running.map((one) => one.stop()));
    await network?.stop();
  };
  const failed = settled.find((one) => one.status === "rejected");
  if (failed) {
    await stop();
    throw failed.reason;
  }
  void network?.ended.then((cause) => {
    if (stopping) return;
    console.error(cause);
    onEnd();
  });
  return { stop };
}

/** Asks where to save a copy of the wallet, and writes it there. True once it is saved. */
export async function saveWallet(window: BrowserWindow, data: string): Promise<boolean> {
  const copy = walletCopy(data);
  if (!copy) return false;
  const { filePath } = await dialog.showSaveDialog(window, { defaultPath: "Livepeer wallet.txt", message: "Anyone who has this file can take the ETH in your wallet." });
  if (!filePath) return false;
  writeFileSync(filePath, copy, { mode: 0o600 });
  // One that was there already keeps who could read it.
  chmodSync(filePath, 0o600);
  writeFileSync(path.join(data, "wallet-saved"), "");
  return true;
}

/** Before there is ETH in it: without a copy, what is in the wallet is lost if the computer is. Asked each time the app opens until there is one. */
export async function askToSaveWallet(window: BrowserWindow, data: string): Promise<void> {
  if (existsSync(path.join(data, "wallet-saved"))) return;
  const { response } = await dialog.showMessageBox(window, {
    type: "info",
    message: "Save a copy of your wallet",
    detail: "Your videos are paid for from a wallet on this computer. Without a copy, the money in it is lost if this computer is. Save the copy somewhere safe, such as your password manager, before you add money.",
    buttons: ["Save a Copy…", "Not Now"],
    defaultId: 0,
    cancelId: 1,
  });
  if (response === 0) await saveWallet(window, data);
}
