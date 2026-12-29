// Starts the programs, waits for each, and stops them all together.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, openSync, closeSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import path from "node:path";

import { networkFiles } from "@livepeer/cli/lib/network-files.mjs";
import { PUBLIC_RPC, addressOf } from "@livepeer/cli/lib/clearinghouse.mjs";

import { PORTS, plan } from "./plan.mjs";

/** Why this machine can't run them, or null. Checked before anything is built or made. */
export const cannotRun = (platform = process.platform) =>
  platform === "win32" ? "the clearinghouse and signer don't run on Windows yet (R17 in docs/engine-requests.md). This runs on macOS and Linux" : null;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The parts of our own environment a program is given: what any program needs to run and reach the network, and no keys. */
const PASSED_ON = ["PATH", "HOME", "USERPROFILE", "SYSTEMROOT", "WINDIR", "TEMP", "TMP", "TMPDIR", "LANG", "APPDATA", "LOCALAPPDATA", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "SSL_CERT_FILE", "SSL_CERT_DIR", "NODE_EXTRA_CA_CERTS"];
export const bareEnv = (env = process.env) => Object.fromEntries(Object.entries(env).filter(([name]) => PASSED_ON.includes(name.toUpperCase())));

export const parseEnv = (text) => Object.fromEntries(text.split(/\r?\n/).map((line) => /^([A-Z_]+)=(.*)$/.exec(line)).filter(Boolean).map(([, name, value]) => [name, value]));

/** How often one that stops before it is ready is started. */
const TRIES = 4;

/** Makes the credentials the programs share, once, and says where to reach Arbitrum One. */
export function prepare(dir, rpcUrl) {
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  networkFiles(dir);
  const rpc = path.join(dir, "secrets", "rpc-url");
  if (rpcUrl || !existsSync(rpc)) writeFileSync(rpc, rpcUrl ?? PUBLIC_RPC, { mode: 0o600 });
}

/** The address of the wallet that pays, or null when there is none yet. */
export function walletIn(dir) {
  const file = path.join(dir, "secrets", "keystore.json");
  return existsSync(file) && existsSync(path.join(dir, "secrets", "keystore-password")) ? addressOf(readFileSync(file, "utf8")) : null;
}

export const networkEnv = (dir) => parseEnv(readFileSync(path.join(dir, "network.env"), "utf8"));

/** Holds every port at once before letting any go, so no two are the same. */
async function freePorts() {
  const held = await Promise.all(PORTS.map(() => new Promise((resolve, reject) => {
    const server = createServer().once("error", reject).listen(0, "127.0.0.1", () => resolve(server));
  })));
  const ports = Object.fromEntries(PORTS.map((name, index) => [name, held[index].address().port]));
  await Promise.all(held.map((server) => new Promise((resolve) => server.close(resolve))));
  return ports;
}

const isFree = (port) => new Promise((resolve) => {
  const server = createServer().once("error", () => resolve(false)).listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
});

const isRunning = (pid) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error.code === "EPERM";
  }
};

/** The processes that hold `dir`. Two signers on one folder would each count the other's payments wrong. */
const holders = (file) => (existsSync(file) ? readFileSync(file, "utf8").split("\n").map(Number).filter((pid) => pid > 0 && isRunning(pid)) : []);

const lastLine = (file, from) => readFileSync(file).subarray(from).toString("utf8").trim().split("\n").at(-1) ?? "";

/**
 * Starts everything on `dir`. Answers once all of it is ready, with `stop()` and with `ended`, which settles when any
 * program stops by itself: the rest are stopped then, since half of them can't pay for a job. `signal` stops it at any
 * point, while it is starting too.
 */
export async function start({ dir, port = 8090, programs, signal, say = () => {}, readyMs = 60_000 }) {
  if (cannotRun()) throw new Error(cannotRun());
  const address = walletIn(dir);
  if (!address) throw new Error("there is no wallet to pay from yet");
  const runFolder = path.join(dir, "run");
  const logs = path.join(dir, "logs");
  for (const folder of [runFolder, logs]) mkdirSync(folder, { recursive: true, mode: 0o700 });
  const pids = path.join(runFolder, "pids");
  const others = holders(pids);
  if (others.length > 0) throw new Error(`it is already running on ${dir} (process ${others.join(", ")}). If those are something else, delete ${pids}`);
  if (!(await isFree(port))) throw new Error(`port ${port} is taken. Choose another with --port`);

  const ports = { ...(await freePorts()), engine: port };
  writeFileSync(path.join(runFolder, "webhook-url"), `http://127.0.0.1:${ports.webhook}/v1/signer/authorize`, { mode: 0o600 });

  const running = [];
  const note = () => writeFileSync(pids, [process.pid, ...running.map(({ child }) => child.pid)].join("\n"), { mode: 0o600 });
  note();
  let stopping = null;
  const stop = () => (stopping ??= (async () => {
    // Last started first, so nothing is asked to pay by something that is still running. Killed if it won't stop.
    for (const { child, done } of [...running].reverse()) {
      child.kill("SIGTERM");
      const late = setTimeout(() => child.kill("SIGKILL"), 40_000);
      await done;
      clearTimeout(late);
    }
    rmSync(pids, { force: true });
  })());

  let fell;
  const ended = new Promise((resolve) => (fell = resolve));
  let failure = null;
  const abort = () => {
    failure ??= new Error("it was stopped");
    void stop().then(() => fell(failure));
  };
  signal?.addEventListener("abort", abort, { once: true });

  const launch = ({ command, args, env, log }) => {
    const output = openSync(log, "a", 0o600);
    const child = spawn(command, args, { cwd: dir, env: { ...bareEnv(), ...env }, stdio: ["ignore", output, output], windowsHide: true });
    closeSync(output);
    const program = { child, how: null };
    program.done = new Promise((resolve) => {
      child.once("exit", (code, by) => resolve((program.how = by ?? code)));
      child.once("error", (error) => resolve((program.how = error.message)));
    });
    running.push(program);
    note();
    return program;
  };

  try {
    if (signal?.aborted) throw new Error("it was stopped");
    for (const { name, command, args, env, ready } of plan({ dir, programs, ports, networkEnv: networkEnv(dir), address })) {
      const log = path.join(logs, `${name}.log`);
      const from = existsSync(log) ? statSync(log).size : 0;
      const said = (how) => new Error(`${name} stopped (${how}): ${lastLine(log, from) || "it said nothing"}. Its log is ${log}`);
      for (let tries = 1; ; tries += 1) {
        const program = launch({ command, args, env, log });
        const by = Date.now() + readyMs;
        while (ready && !failure && program.how === null) {
          const answer = await fetch(ready, { signal: AbortSignal.timeout(2000) }).catch(() => null);
          if (answer?.ok) break;
          if (Date.now() > by) throw new Error(`${name} wasn't ready after ${readyMs / 1000} s${answer ? ` (HTTP ${answer.status}: ${(await answer.text()).slice(0, 300)})` : ""}. Its log is ${log}`);
          await wait(200);
        }
        if (failure) throw failure;
        if (program.how === null) {
          void program.done.then(async (how) => {
            if (stopping) return;
            failure = said(how);
            await stop();
            fell(failure);
          });
          break;
        }
        // Some stop at once if the RPC turns them away, which Arbitrum's public one now and then does. Docker starts them again too.
        running.pop();
        if (tries === TRIES) throw said(program.how);
        await wait(3000 * tries);
        if (failure) throw failure;
      }
      say(name);
    }
  } catch (error) {
    await stop();
    throw error;
  }
  return { address, url: `http://127.0.0.1:${port}`, ports, stop, ended };
}
