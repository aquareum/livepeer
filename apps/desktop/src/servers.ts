import { createServer, type AddressInfo } from "node:net";
import path from "node:path";

import { utilityProcess, type UtilityProcess } from "electron";

/** A port nobody is using: the one asked for, if it is free, or any other. A server takes it a moment later. */
export async function freePort(wanted = 0): Promise<number> {
  const server = createServer();
  try {
    await new Promise<void>((done, fail) => server.once("error", fail).listen(wanted, "127.0.0.1", done));
  } catch (cause) {
    if (wanted === 0) throw cause;
    return freePort();
  }
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return port;
}

const START_MS = 30_000;

export interface Server {
  /** Done once it has let go of its port and its files. */
  stop(): Promise<void>;
}

/** Runs one of the built servers, in a process of its own. It is ready once `asks` answers. `onEnd` is told when it stops without being asked to. */
export async function startServer({ name, file, port, asks, env, onEnd }: { name: string; file: string; port: number; asks: string; env: Record<string, string>; onEnd: () => void }): Promise<Server> {
  let stopping = false;
  let ended = false;
  let ready = false;
  const child: UtilityProcess = utilityProcess.fork(file, [], { cwd: path.dirname(file), serviceName: name, stdio: "pipe", env: { NODE_ENV: "production", HOSTNAME: "127.0.0.1", PORT: String(port), ...env } });
  child.stdout?.on("data", (words: Buffer) => process.stdout.write(words));
  child.stderr?.on("data", (words: Buffer) => process.stderr.write(words));
  const exited = new Promise<void>((done) => {
    child.once("exit", () => {
      ended = true;
      done();
      if (ready && !stopping) onEnd();
    });
  });
  const stop = () => {
    stopping = true;
    if (!ended) child.kill();
    return exited;
  };
  const until = Date.now() + START_MS;
  while (!ended && Date.now() < until) {
    // Any answer will do.
    if (await fetch(`http://127.0.0.1:${port}${asks}`, { redirect: "manual" }).then(() => true, () => false)) {
      ready = true;
      return { stop };
    }
    await new Promise((done) => setTimeout(done, 60));
  }
  void stop();
  throw new Error(`${name} didn't start.`);
}
