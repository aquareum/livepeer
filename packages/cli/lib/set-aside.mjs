#!/usr/bin/env node
// Runs beside the signer (deploy/compose.yaml, `wallet`) and sets aside, for jobs, the ETH that arrives in the wallet
// they are both given, and takes it back when its owner asks for that in the console. It listens on nothing. It asks the
// console for one of three words, and can move ETH between two places only: the wallet, and the wallet's own deposit and
// reserve in Livepeer's TicketBroker contract (docs/clearinghouse-setup.md).
import { execFile } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { RESERVE_WEI, SETTING_ASIDE, addressOf, balanceOf, escrowOf, eth, roundNow, toSetAside, walletFlags } from "./clearinghouse.mjs";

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

/** How often the network is asked whether it lets go of ETH that was asked for back, which takes about two days. */
const WAITED_MS = 300_000;

/**
 * What the console wants done with the ETH: "on" to have what arrives set aside, "back" to take it all back, "again" to
 * start after that. Null when it can't be told. It is one of three words and a share, so whoever controls the console can
 * stop this instance's jobs but can't name an amount or a place to send ETH to.
 */
export async function wanted(url) {
  if (!url) return { payments: "on" };
  try {
    const response = await fetch(`${url}/api/wallet`, { redirect: "error", signal: AbortSignal.timeout(5000) });
    const { payments, reserve_share: share = 0 } = await response.json();
    if (!response.ok || !["on", "back", "again"].includes(payments) || !Number.isInteger(share) || share < 0 || share > 1000) return null;
    return { payments, share };
  } catch {
    return null;
  }
}

/** Looks once, and does what there is to do. Answers with what that was, or null when there was nothing. */
export function looker({ chain: run, address, balance, folder = SECRETS, on, wants = async () => ({ payments: "on" }), now = Date.now }) {
  const send = (args) => run(["ticketbroker", ...args, "--submit", ...walletFlags(folder)], { online: true });
  /** When the network was last seen to be still holding ETH asked for back. */
  let waited = null;
  /** Whether nothing is on its way back any more, since its owner said to start again. */
  let restarted = false;

  const takeBack = async () => {
    if (waited !== null && now() - waited < WAITED_MS) return null;
    const { deposit, reserve, withdrawRound } = await escrowOf(run, address);
    const all = deposit + reserve;
    if (all === 0n) {
      waited = now();
      return null;
    }
    if (withdrawRound === 0n) {
      if (!on()) return null;
      await send(["unlock"]);
      return `asked for ${eth(all)} ETH back. The network lets go of it in about two days`;
    }
    if (withdrawRound > (await roundNow(run))) {
      waited = now();
      return null;
    }
    // Asked again last, since someone may have started payments again meanwhile.
    if (!on() || (await wants())?.payments !== "back") return null;
    await send(["withdraw"]);
    return `${eth(all)} ETH is back in the wallet`;
  };

  return async () => {
    // Read each time: its owner turns this off to take their ETH back, and it must not be put in again then.
    if (!on()) return null;
    const want = await wants();
    if (want?.payments === "back") {
      restarted = false;
      return takeBack();
    }
    waited = null;
    const again = want?.payments === "again";
    if (again && !restarted) {
      const { deposit, reserve, withdrawRound } = await escrowOf(run, address);
      if (withdrawRound !== 0n && deposit + reserve > 0n) {
        await send(["cancel-unlock"]);
        return "payments started again";
      }
      restarted = true;
    }
    const has = await balance();
    if (!toSetAside({ balance: has, reserve: RESERVE_WEI })) return null;
    const held = await escrowOf(run, address);
    const none = held.deposit + held.reserve === 0n;
    // While the console can't be asked, nothing is done that would undo what its owner may have asked for: setting ETH aside
    // calls off taking it back, and what has just come back would be put in again.
    if (want === null && (none || held.withdrawRound !== 0n)) return null;
    const parts = toSetAside({ balance: has, reserve: held.reserve, share: again && none ? want.share : 0 });
    // Asked again last, since its owner may have asked for it back meanwhile.
    if (!parts || !on() || (await wants())?.payments !== want?.payments) return null;
    await send(["fund", "--base-units", "--deposit", String(parts.deposit), "--reserve", String(parts.reserve)]);
    return `${eth(parts.deposit + parts.reserve)} ETH set aside to pay for jobs`;
  };
}

async function main() {
  const address = addressOf(read("keystore.json"));
  if (!address) throw new Error("the wallet file doesn't say which address it is for");
  const on = () => read("set-aside") === SETTING_ASIDE;
  say(on() ? `watching ${address}` : `off, so ETH that arrives in ${address} stays there`);
  const look = looker({ chain, address, balance: () => balanceOf(read("rpc-url"), address), on, wants: () => wanted(process.env.APP_URL) });
  let said = null;
  for (;;) {
    let rest = LOOK_MS;
    try {
      const done = await look();
      if (done !== null) {
        say(done);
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
