// `livepeer clearinghouse`: everything between "I have a server" and "jobs can be paid for", in one command. It can be
// stopped and run again at any point: what is done is found on disk or on chain, and not done twice.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

import { FEES_WEI, PUBLIC_RPC, balanceOf, eth, ethPrice, funding, isArbitrumOne, readyAt, report, split, topUp, usdOf } from "./clearinghouse.mjs";
import { networkFiles, networkUser } from "./network-files.mjs";

/** A step that couldn't be done. `problem` is what the console says about it; the message is for the terminal. */
class Stopped extends Error {
  constructor(message, problem = "other") {
    super(message);
    this.problem = problem;
  }
}

const tick = (text) => process.stdout.write(`\u2713 ${text}\n`);
const say = (text = "") => process.stdout.write(`${text}\n`);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lastLine = (text) => text.trim().split("\n").at(-1) ?? "";
const dollars = (amount) => `$${Math.round(amount)}`;

/** Runs a program and keeps what it said. Not `spawnSync`, so the console goes on hearing that setup is alive. */
export function run(command, args, { cwd, env } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => (stdout += chunk));
    child.stderr.on("data", (chunk) => (stderr += chunk));
    child.on("error", (error) => resolve({ ok: false, stdout, stderr: error.message }));
    child.on("close", (code) => resolve({ ok: code === 0, stdout, stderr }));
  });
}

/** Left in the secrets folder until setup is done, so that one that stopped near its end is carried on with. */
const UNFINISHED = "setup-unfinished";
export const setupUnfinished = (folder) => existsSync(path.join(folder, "secrets", UNFINISHED));

const outOfSpace = (text) => /no space left on device/i.test(text);

/** Questions in the terminal. What is typed for a hidden one is never shown. */
function terminal() {
  let hidden = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!hidden) process.stdout.write(chunk);
      done();
    },
  });
  const lines = createInterface({ input: process.stdin, output, terminal: true });
  lines.on("SIGINT", () => {
    say("\nStopped. Run the same command again to carry on from here.");
    process.exit(130);
  });
  return {
    ask: async (question) => (await lines.question(question)).trim(),
    async secret(question) {
      process.stdout.write(question);
      hidden = true;
      try {
        return await lines.question("");
      } finally {
        hidden = false;
        say();
      }
    },
    close: () => lines.close(),
  };
}

/**
 * livepeer/node's `livepeer-chain`, in the signer's own image: it makes the wallet, opens it and moves its ETH. It is
 * given the secrets folder and nothing else, and a network only for what needs one, so making a wallet has none.
 */
function chainTool({ image, user, secrets }) {
  return async (args, { online = false, write = false } = {}) => {
    const call = () => run("docker", [
      "run", "--rm", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true",
      "--user", user, "--network", online ? "bridge" : "none",
      "--volume", `${secrets}:/wallet${write ? "" : ":ro"}`,
      "--entrypoint", "/usr/local/bin/livepeer-chain", image,
      ...args, "--output", "json", ...(online ? ["--rpc-url-file", "/wallet/rpc-url"] : []),
    ]);
    let answer = await call();
    // Reading can be asked again, and a shared RPC now and then refuses. A transaction is never sent twice.
    for (let again = 1; !answer.ok && online && !args.includes("--submit") && again <= 3; again += 1) {
      await wait(3000 * again);
      answer = await call();
    }
    if (!answer.ok) throw new Stopped(lastLine(answer.stderr) || "the payment service's wallet tool failed", outOfSpace(answer.stderr) ? "disk" : "other");
    // One record a line. The last says how it ended.
    return JSON.parse(lastLine(answer.stdout));
  };
}

const wallet = (name = "keystore.json", password = "keystore-password") => ["--keystore-file", `/wallet/${name}`, "--keystore-password-file", `/wallet/${password}`];
const addressIn = (file) => {
  try {
    const { address } = JSON.parse(readFileSync(file, "utf8"));
    return /^(0x)?[0-9a-f]{40}$/i.test(address) ? `0x${address.replace(/^0x/i, "")}` : null;
  } catch {
    return null;
  }
};

/** Makes a wallet, and doesn't let it be used until its owner has a copy. One left from a run that stopped is shown again. */
async function makeWallet({ chain, secrets, terminal: ask, own }) {
  const file = path.join(secrets, "new-wallet.json");
  const passwordFile = path.join(secrets, "new-wallet-password");
  if (!existsSync(file) || !existsSync(passwordFile)) {
    rmSync(file, { force: true });
    writeFileSync(passwordFile, randomBytes(24).toString("base64url"), { mode: 0o600 });
    own();
    await chain(["account", "create", ...wallet("new-wallet.json", "new-wallet-password")], { write: true });
  }
  const password = readFileSync(passwordFile, "utf8");
  say("\nSave these two in your password manager. Together they are your wallet:");
  say("without them the money is lost if this server is. Anyone who has both can take all of it, the reserve included.\n");
  say(`Wallet file\n${readFileSync(file, "utf8").trim()}\n`);
  say(`Password\n${password}\n`);
  while ((await ask.secret("Paste the password back from where you saved it: ")) !== password) say("That isn't it. Copy it from where you saved it, not from here.");
  // Clears the screen and what is above it, so the wallet isn't left in the terminal.
  process.stdout.write("\u001b[2J\u001b[3J\u001b[H");
  renameSync(passwordFile, path.join(secrets, "keystore-password"));
  renameSync(file, path.join(secrets, "keystore.json"));
  tick("Wallet made and saved. Its key stays on this server.");
}

/** Takes a wallet someone already has: its file and password, given here and never to the console. */
async function takeWallet({ chain, secrets, terminal: ask, own }) {
  say("\nIts key has to stay on this server, because payments are signed without you. Use a wallet you keep only for this.");
  say("To pay from an everyday wallet such as MetaMask, make a new one here and send ETH to it.\n");
  for (;;) {
    const given = (await ask.ask("Wallet file (JSON): ")).replace(/^~(?=\/)/, process.env.HOME ?? "~");
    if (!existsSync(given)) {
      say("There's no file there.");
      continue;
    }
    if (!addressIn(given)) {
      say("That file doesn't say which address it is for, and the payment service refuses one that doesn't.");
      continue;
    }
    const password = await ask.secret("Password (hidden as you type): ");
    const names = ["own-wallet.json", "own-wallet-password"].map((name) => path.join(secrets, name));
    writeFileSync(names[0], readFileSync(given), { mode: 0o600 });
    writeFileSync(names[1], password, { mode: 0o600 });
    // Signs a word with it, offline: the only way to know that the password opens it.
    writeFileSync(path.join(secrets, "check"), "livepeer", { mode: 0o600 });
    own();
    try {
      await chain(["sign", "message", "--message-file", "/wallet/check", ...wallet("own-wallet.json", "own-wallet-password")]);
    } catch {
      for (const name of names) rmSync(name, { force: true });
      say("That password doesn't open that wallet.");
      continue;
    } finally {
      rmSync(path.join(secrets, "check"), { force: true });
    }
    renameSync(names[1], path.join(secrets, "keystore-password"));
    renameSync(names[0], path.join(secrets, "keystore.json"));
    tick("Wallet opened. Its key stays on this server.");
    return;
  }
}

const escrowOf = async (chain, address) => {
  const held = await chain(["ticketbroker", "get", "--account", address], { online: true });
  return { deposit: BigInt(held.deposit_wei), reserve: BigInt(held.reserve_wei), withdrawRound: BigInt(held.withdraw_round) };
};
const roundNow = async (chain) => BigInt((await chain(["round", "get"], { online: true })).current_round);
const setAside = (chain, { deposit, reserve }) => chain(["ticketbroker", "fund", "--base-units", "--deposit", String(deposit), "--reserve", String(reserve), "--submit", ...wallet()], { online: true });

/** Puts what someone added to the wallet since into what pays for jobs. Setup did this the first time. */
async function addMore({ chain, rpc, address, terminal: ask, tell }) {
  const [balance, price, held] = [await balanceOf(rpc, address), await ethPrice(rpc), await escrowOf(chain, address)];
  const parts = topUp({ balance, reserve: held.reserve });
  if (parts.short > 0n) {
    say(`Jobs can't run until the reserve is full again. Send ${eth(parts.short)} ETH (about ${dollars(usdOf(parts.short, price))}) on Arbitrum One to\n${address}\nthen run this again.`);
    return;
  }
  const more = parts.deposit + parts.reserve;
  if (more < FEES_WEI) {
    say(`Your clearinghouse is set up. To add money, send ETH on Arbitrum One to\n${address}\nthen run this again. Raise the spending limit in the console, under Funding.`);
    return;
  }
  say(`Your wallet has ${eth(more)} ETH (about ${dollars(usdOf(more, price))}) that isn't set aside for jobs yet.`);
  if (held.withdrawRound !== 0n && held.deposit + held.reserve > 0n) say("You asked for the rest back. Setting more aside stops that, and jobs run again.");
  if (/^n/i.test(await ask.ask("Set it aside now? (Y/n) "))) return;
  await setAside(chain, parts);
  await tell({ taking_back: null });
  tick(`${eth(more)} ETH set aside to pay for jobs`);
  say("Raise the spending limit in the console, under Funding, if you want more spent.");
}

/** Takes unspent ETH back to the wallet. The network makes everyone wait before it lets go, so this is run twice. */
async function withdraw({ chain, address, terminal: ask, tell }) {
  const held = await escrowOf(chain, address);
  const total = held.deposit + held.reserve;
  if (total === 0n) {
    say("Nothing is set aside for jobs, so there is nothing to take back.");
    return;
  }
  const day = (at) => at.toLocaleString("en", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  const waiting = async (roundsLeft) => {
    const at = readyAt(roundsLeft);
    await tell({ taking_back: { eth: eth(total), ready_at: at.toISOString(), done: false } });
    return day(at);
  };
  if (held.withdrawRound === 0n) {
    say(`${eth(total)} ETH is set aside for jobs: ${eth(held.deposit)} to spend and ${eth(held.reserve)} in reserve.`);
    say("Taking it back takes about two days, and this instance can't run jobs from now until you add ETH again.");
    if (!/^y/i.test(await ask.ask("Take it all back? (y/N) "))) return;
    await chain(["ticketbroker", "unlock", "--submit", ...wallet()], { online: true });
    tick(`Asked for it back. Run this again to finish, by ${await waiting((await escrowOf(chain, address)).withdrawRound - (await roundNow(chain)))}. Your console shows the date too.`);
    return;
  }
  const left = held.withdrawRound - (await roundNow(chain));
  if (left > 0n) {
    say(`Not yet. It's ready by ${await waiting(left)}. Run this again then.`);
    return;
  }
  await chain(["ticketbroker", "withdraw", "--submit", ...wallet()], { online: true });
  await tell({ taking_back: { eth: eth(total), ready_at: new Date().toISOString(), done: true } });
  tick(`${eth(total)} ETH is back in your wallet, ${address}`);
  say("To move it on, open the wallet in an app such as MetaMask with the wallet file and password you saved, and send it from there.");
}

/**
 * `tools` is what the CLI already knows how to do: `env()` reads .env, `save(values)` writes to it, `livepeer(args)`
 * runs another of its commands, `compose(args)` runs Compose, and `url` is where the app answers on this machine.
 */
export async function clearinghouse({ action, limit, rpcUrl, folder, settingUp, tools }) {
  const secrets = path.join(folder, "secrets");
  const env = tools.env();
  const state = { step: "preparing", limit_usd: limit, wallet: null, address: null, send_eth: null, send_usd: null, reserve_usd: null, arrived_eth: null, problem: null };
  // One at a time, so a report that is still on its way can't land after a newer one and undo it.
  let last = Promise.resolve(false);
  const send = (about) => (last = last.then(() => report({ url: tools.url, secret: env.SESSION_SECRET, about })));
  const tell = (changes = {}) => {
    Object.assign(state, changes);
    return settingUp ? send({ setup: state }) : Promise.resolve(false);
  };
  const beat = setInterval(() => void tell(), 10_000);
  const questions = terminal();
  try {
    if (settingUp) say("Getting the payment service ready. The first time takes several minutes.");
    await tell();
    networkFiles(folder);
    if (settingUp) writeFileSync(path.join(secrets, UNFINISHED), "", { mode: 0o600 });
    const own = () => tools.save({ NETWORK_USER: networkUser(folder) });
    own();
    const rpcFile = path.join(secrets, "rpc-url");
    if (rpcUrl || !existsSync(rpcFile)) {
      if (!(await isArbitrumOne(rpcUrl ?? PUBLIC_RPC))) throw new Stopped("that RPC address isn't for Arbitrum One", "rpc");
      writeFileSync(rpcFile, rpcUrl ?? PUBLIC_RPC, { mode: 0o600 });
      own();
    }
    const rpc = readFileSync(rpcFile, "utf8").trim();
    const built = await tools.compose(["build", "signer"]);
    if (!built.ok) throw new Stopped(`the payment service couldn't be built: ${lastLine(built.stderr)}`, outOfSpace(built.stderr) ? "disk" : "build");
    const chain = chainTool({ image: tools.image, user: process.env.NETWORK_USER || tools.env().NETWORK_USER, secrets });
    if (settingUp) tick("Payment service ready");

    const keystore = path.join(secrets, "keystore.json");
    if (!existsSync(keystore) || !existsSync(path.join(secrets, "keystore-password"))) {
      if (action !== undefined) throw new Stopped("there is no wallet here yet. Run: livepeer clearinghouse");
      if (existsSync(keystore)) throw new Stopped(`${keystore} has no password beside it. Put it in ${path.join(secrets, "keystore-password")}, or move the wallet away to start again`);
      await tell({ step: "wallet" });
      say("\nWhich wallet should pay for jobs?\n  1  Make a new one (recommended)\n  2  Use my own");
      let choice = "";
      while (!["1", "2"].includes(choice)) choice = (await questions.ask("1 or 2? (1) ")) || "1";
      await (choice === "1" ? makeWallet : takeWallet)({ chain, secrets, terminal: questions, own });
      own();
      state.wallet = choice === "1" ? "new" : "own";
    }
    const address = addressIn(keystore);
    if (!address) throw new Stopped(`${keystore} doesn't say which address it is for, and the payment service refuses one that doesn't`);

    if (action === "withdraw") return await withdraw({ chain, address, terminal: questions, tell: send });
    if (!settingUp) return await addMore({ chain, rpc, address, terminal: questions, tell: send });

    // What is needed, from what the wallet and the network already hold.
    const [price, held, first] = [await ethPrice(rpc), await escrowOf(chain, address), await balanceOf(rpc, address)];
    if (held.withdrawRound !== 0n && held.deposit + held.reserve > 0n) throw new Stopped("this wallet's ETH is being taken back. Finish that with: livepeer clearinghouse withdraw");
    const need = funding({ limitUsd: limit, price, balance: first, deposit: held.deposit, reserve: held.reserve });
    if (need.deposit + need.reserve > 0n) {
      const wanted = need.deposit + need.reserve + FEES_WEI;
      let parts = split({ need, balance: first });
      if (!parts) {
        const asks = (balance) => {
          const missing = funding({ limitUsd: limit, price, balance, deposit: held.deposit, reserve: held.reserve }).send;
          return { send_eth: eth(missing), send_usd: Math.round(usdOf(missing, price)), arrived_eth: balance > first ? eth(balance - first) : null };
        };
        await tell({ step: "eth", address, reserve_usd: Math.round(usdOf(need.reserve, price)), ...asks(first) });
        say(`\nSend ${state.send_eth} ETH (about ${dollars(state.send_usd)}) on Arbitrum One to\n${address}\n`);
        say(`${dollars(limit)} of it is for jobs.${need.reserve > 0n ? ` About ${dollars(usdOf(need.reserve, price))} is a reserve the network asks for: it isn't spent while you have money for jobs, and you can take it back.` : ""}`);
        say("Anyone who gets into this server could take all of it, the reserve included, so send only what you plan to use.\n");
        say("Waiting for it. You can stop this and run it again later.");
        let seen = first;
        for (;;) {
          await wait(10_000);
          // One missed answer is nothing: the next is ten seconds away.
          const balance = await balanceOf(rpc, address).catch(() => seen);
          if (balance === seen) continue;
          tick(`${eth(balance > seen ? balance - seen : 0n)} ETH arrived`);
          seen = balance;
          parts = split({ need, balance });
          if (parts) break;
          await tell(asks(balance));
          say(`Send ${state.send_eth} ETH more to the same address.`);
        }
      } else if (state.wallet !== "new") {
        say(`\nYour wallet holds ${eth(first)} ETH. Setting ${eth(wanted - FEES_WEI)} ETH aside for jobs costs a small network fee.`);
        if (/^n/i.test(await questions.ask("Go ahead? (Y/n) "))) throw new Stopped("nothing was moved. Run this again when you're ready");
      }
      await tell({ step: "starting", address, send_eth: null, send_usd: null, arrived_eth: null });
      await setAside(chain, parts);
      tick(`${eth(parts.deposit + parts.reserve)} ETH set aside to pay for jobs`);
    }

    await tell({ step: "starting", address });
    say("Starting your clearinghouse. This takes several minutes the first time.");
    tools.save({ BATTERIES_ONCHAIN_LISTENER: "true", PAYER_ADDRESS: address });
    for (const args of [["setup", "--network"], ["connect-engine", "--grant-usd", String(limit)], ["setup", "--network"]]) {
      const done = await tools.livepeer(args);
      if (!done.ok) throw new Stopped(done.error, outOfSpace(done.error) ? "disk" : "start");
    }
    rmSync(path.join(secrets, UNFINISHED), { force: true });
    // The console waits for this one, and may still be coming back up.
    for (let left = 20; !(await tell({ step: "ready" })) && left > 0; left -= 1) await wait(3000);
    tick("Ready to run jobs. Go back to your console.");
  } catch (error) {
    await tell({ problem: error instanceof Stopped ? error.problem : "other" });
    throw error;
  } finally {
    clearInterval(beat);
    questions.close();
  }
}
