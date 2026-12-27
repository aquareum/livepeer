#!/usr/bin/env node
// Runs beside the signer (deploy/compose.yaml, `wallet`) and sets aside, for jobs, the ETH that arrives in the wallet
// they are both given. It listens on nothing, is told nothing and can send ETH to one place only: the wallet's own
// deposit and reserve in Livepeer's TicketBroker contract (docs/clearinghouse-setup.md).
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { RESERVE_WEI, SETTING_ASIDE, addressOf, balanceOf, escrowOf, eth, toSetAside, walletFlags } from "./clearinghouse.mjs";

const SECRETS = "/run/secrets";
/**
 * How often the wallet is looked at, which is most of what someone adding ETH waits for. Each look asks the RPC one thing, so this
 * stays inside what the free plans of common providers allow in a day.
 */
const LOOK_MS = 4000;
/** How long to leave it once a transaction is sent, for the network to take it, or the same ETH would be sent again. */
const SENT_MS = 10_000;
/** How long to leave it after something went wrong. */
const REST_MS = 60_000;

/** One of the files the container is given. */
const read = (name) => readFileSync(`${SECRETS}/${name}`, "utf8").trim();
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const say = (text) => process.stdout.write(`${new Date().toISOString()} ${text}\n`);

const chain = (args) =>
  new Promise((resolve, reject) => {
    execFile("livepeer-chain", [...args, "--output", "json", "--rpc-url-file", `${SECRETS}/rpc-url`], { timeout: 180_000 }, (error, stdout, stderr) => {
      if (error) reject(new Error(stderr.trim().split("\n").at(-1) || "livepeer-chain failed"));
      else resolve(JSON.parse(stdout.trim().split("\n").at(-1)));
    });
  });

/** Looks once, and sets aside what there is to. Answers with how much that was, or null when there was nothing to do. */
export async function look({ chain: run, address, balance, folder = SECRETS, on }) {
  // Read each time: its owner turns this off to take their ETH back, and it must not be put in again then.
  if (!on()) return null;
  const has = await balance();
  if (!toSetAside({ balance: has, reserve: RESERVE_WEI })) return null;
  const parts = toSetAside({ balance: has, reserve: (await escrowOf(run, address)).reserve });
  if (!parts || !on()) return null;
  await run(["ticketbroker", "fund", "--base-units", "--deposit", String(parts.deposit), "--reserve", String(parts.reserve), "--submit", ...walletFlags(folder)], { online: true });
  return parts.deposit + parts.reserve;
}

async function main() {
  const address = addressOf(read("keystore.json"));
  if (!address) throw new Error("the wallet file doesn't say which address it is for");
  const on = () => read("set-aside") === SETTING_ASIDE;
  say(on() ? `watching ${address}` : `off, so ETH that arrives in ${address} stays there`);
  let said = null;
  for (;;) {
    let rest = LOOK_MS;
    try {
      const amount = await look({ chain, address, balance: () => balanceOf(read("rpc-url"), address), on });
      if (amount !== null) {
        say(`${eth(amount)} ETH set aside to pay for jobs`);
        rest = SENT_MS;
      }
      said = null;
    } catch (error) {
      // Once for each thing that goes wrong, however long it lasts. A transaction that may have been sent is given time to land.
      if (error.message !== said) say(`error: ${error.message}`);
      said = error.message;
      rest = REST_MS;
    }
    await wait(rest);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  // The first process in a container has no default way to stop.
  for (const signal of ["SIGTERM", "SIGINT"]) process.on(signal, () => process.exit(0));
  await main();
}
