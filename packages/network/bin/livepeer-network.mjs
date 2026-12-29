#!/usr/bin/env node
/**
 * livepeer-network build | wallet | start | admin-key
 *
 * The engine, discovery, clearinghouse and signer on this machine, without Docker (packages/network/README.md).
 */
import { spawnSync } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

import { makeWallet, terminal } from "@livepeer/cli/lib/clearinghouse-setup.mjs";

import { chainTool } from "../lib/chain.mjs";
import { engineEnv, PORTS } from "../lib/plan.mjs";
import { build, isBuilt, programsFolder, programsIn } from "../lib/programs.mjs";
import { bareEnv, cannotRun, networkEnv, prepare, start, walletIn } from "../lib/run.mjs";

const USAGE = `livepeer-network <command> [options]

Commands
  build       Build the programs for this machine, from the versions in release.config.json
  wallet      Make the wallet that pays for jobs, and save a copy of it
  start       Start the engine, discovery, clearinghouse and signer. Ctrl+C stops them all
  admin-key   Print the engine's first admin key, once, for livepeer connect-engine

Options
  --dir <folder>      Where the wallet, keys and records are kept (default: ~/.livepeer/network)
  --port <number>     Where the engine answers (start; default: 8090)
  --rpc-url <address> An Arbitrum One RPC address of your own (default: Arbitrum's public one)
`;

const say = (text) => process.stdout.write(`${text}\n`);
const NAMES = { clearinghouse: "Clearinghouse", discovery: "Discovery", signer: "Signer", engine: "Engine", wallet: "Wallet" };

function built() {
  const folder = programsFolder();
  if (!isBuilt(folder)) throw new Error("the programs aren't built yet, or are from another version. Run: livepeer-network build");
  return programsIn(folder);
}

const commands = {
  build() {
    build({ say: (name) => say(`Building: ${name}`) });
    say("Built. Next: livepeer-network wallet");
  },
  async wallet({ dir, rpcUrl }) {
    if (cannotRun()) throw new Error(cannotRun());
    const { chain: program } = built();
    prepare(dir, rpcUrl);
    const there = walletIn(dir);
    if (there) return say(`This wallet pays for jobs: ${there}`);
    if (!process.stdin.isTTY) throw new Error("a wallet is made in a terminal, because its copy has to be saved by a person");
    const secrets = path.join(dir, "secrets");
    const questions = terminal();
    try {
      await makeWallet({ chain: chainTool({ program, secrets, env: bareEnv() }), secrets, terminal: questions, own() {} });
    } finally {
      questions.close();
    }
    say(`Next: livepeer-network start`);
  },
  async start({ dir, port, rpcUrl }) {
    const programs = built();
    prepare(dir, rpcUrl);
    if (!walletIn(dir)) throw new Error("there is no wallet to pay from yet. Run: livepeer-network wallet");
    // Listened for from before the first program starts, so stopping halfway leaves none of them running.
    const stopped = new AbortController();
    for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stopped.abort());
    const orStopped = (error) => {
      if (!stopped.signal.aborted) throw error;
      process.exit(0);
    };
    const network = await start({ dir, port, programs, signal: stopped.signal, say: (name) => say(`\u2713 ${NAMES[name]}`) }).catch(orStopped);
    say(`\nThe engine is at ${network.url}\nThe wallet that pays for jobs is ${network.address}\nCtrl+C stops everything.`);
    orStopped(await network.ended);
  },
  "admin-key"({ dir }) {
    const { engine } = built();
    prepare(dir);
    // It writes to the engine's database and asks no other program, so their addresses only have to be well formed.
    const ports = Object.fromEntries([...PORTS, "engine"].map((name) => [name, 1]));
    const done = spawnSync(engine, ["bootstrap-admin", "--label", "livepeer-network"], { cwd: dir, encoding: "utf8", env: { ...bareEnv(), ...engineEnv({ dir, ports, networkEnv: networkEnv(dir) }) } });
    let token = null;
    try {
      token = JSON.parse(done.stdout).token;
    } catch {
      // What it said is given below.
    }
    if (done.status !== 0 || !token) throw new Error((done.stderr || done.stdout || String(done.error)).trim().split("\n").at(-1));
    say(token);
  },
};

try {
  const { values, positionals } = parseArgs({ allowPositionals: true, options: { dir: { type: "string" }, port: { type: "string", default: "8090" }, "rpc-url": { type: "string" }, help: { type: "boolean" } } });
  const command = commands[positionals[0]];
  if (!command || positionals.length > 1 || values.help) {
    process.stdout.write(USAGE);
    process.exit(values.help ? 0 : 2);
  }
  const port = Number(values.port);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) throw new Error("--port is a number from 1 to 65535");
  await command({ dir: path.resolve(values.dir ?? path.join(homedir(), ".livepeer", "network")), port, rpcUrl: values["rpc-url"] });
} catch (error) {
  process.stderr.write(`livepeer-network: ${error.message}\n`);
  process.exit(1);
}
