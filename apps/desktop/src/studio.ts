import { createServer, type AddressInfo } from "node:net";
import path from "node:path";

import { utilityProcess, type UtilityProcess } from "electron";

/** A port nobody is using. Studio takes it a moment later. */
export async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((done, fail) => server.once("error", fail).listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

const START_MS = 30_000;

export interface Studio {
  stop(): void;
}

/**
 * Runs Studio's own server (`apps/studio`), in a process of its own. It is ready once it answers. `onEnd` is told when it
 * stops without being asked to.
 */
export async function startStudio({ folder, port, env, onEnd }: { folder: string; port: number; env: Record<string, string>; onEnd: () => void }): Promise<Studio> {
  let stopping = false;
  let ended = false;
  let ready = false;
  const child: UtilityProcess = utilityProcess.fork(path.join(folder, "server.js"), [], { cwd: folder, serviceName: "Livepeer Studio", stdio: "pipe", env: { NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: String(port), ...env } });
  child.stdout?.on("data", (words: Buffer) => process.stdout.write(words));
  child.stderr?.on("data", (words: Buffer) => process.stderr.write(words));
  child.once("exit", () => {
    ended = true;
    if (ready && !stopping) onEnd();
  });
  const stop = () => {
    stopping = true;
    child.kill();
  };
  const until = Date.now() + START_MS;
  while (!ended && Date.now() < until) {
    // Any answer will do. It turns away whoever isn't the window, this included.
    if (await fetch(`http://127.0.0.1:${port}/studio/gateway`, { redirect: "manual" }).then(() => true, () => false)) {
      ready = true;
      return { stop };
    }
    await new Promise((done) => setTimeout(done, 60));
  }
  stop();
  throw new Error("Studio didn't start.");
}
