// The wallet that pays for jobs, and the services that pay from it: `livepeer setup` makes the one and starts the others,
// and `livepeer clearinghouse` does what is left to do with them afterwards. Setup can be stopped and run again at any
// point: what is done is found on disk or on chain, and not done twice.
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";

import { PUBLIC_RPC, SETTING_ASIDE, addressOf, balanceOf, escrowOf, eth, isArbitrumOne, readyAt, roundNow, toSetAside, walletFlags } from "./clearinghouse.mjs";
import { networkFiles, networkUser } from "./network-files.mjs";

const tick = (text) => process.stdout.write(`\u2713 ${text}\n`);
const say = (text = "") => process.stdout.write(`${text}\n`);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const lastLine = (text) => text.trim().split("\n").at(-1) ?? "";

/** Waits for something that takes minutes, and shows on one line that it is still going. */
async function working(about, job) {
  if (!process.stdout.isTTY) return job;
  const since = Date.now();
  const show = () => {
    const seconds = Math.round((Date.now() - since) / 1000);
    process.stdout.write(`\r\u001b[K  ${about}: ${seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min ${seconds % 60} s`}`);
  };
  show();
  const timer = setInterval(show, 1000);
  try {
    return await job;
  } finally {
    clearInterval(timer);
    process.stdout.write("\r\u001b[K");
  }
}

/** Runs a program and keeps what it said. */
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

/** Questions in the terminal. What is typed for a hidden one is never shown. */
export function terminal() {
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
  const chain = async (args, { online = false, write = false } = {}) => {
    const call = () => run("docker", [
      "run", "--rm", "--read-only", "--cap-drop", "ALL", "--security-opt", "no-new-privileges:true",
      "--user", user, "--network", online ? "bridge" : "none",
      // The program looks for settings in its home, and only the image's own account can open the one it has there.
      "--env", "HOME=/tmp",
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
    if (!answer.ok) throw new Error(lastLine(answer.stderr) || "the payment service's wallet tool failed");
    // One record a line. The last says how it ended.
    return JSON.parse(lastLine(answer.stdout));
  };
  return Object.assign(chain, { folder: WALLET });
}

/** Where `chainTool` is given the secrets folder. */
const WALLET = "/wallet";
const wallet = (name, password) => walletFlags(WALLET, name, password);
const addressIn = (file) => addressOf(readFileSync(file, "utf8"));

const newWallet = (secrets) => [path.join(secrets, "new-wallet.json"), path.join(secrets, "new-wallet-password")];

/**
 * Makes a wallet that isn't used yet, unless one is left from a run that stopped. `chain.folder` is where `chain` finds
 * `secrets` (packages/network runs it without Docker).
 */
export async function createWallet({ chain, secrets, own = () => {} }) {
  const [file, passwordFile] = newWallet(secrets);
  if (!existsSync(file) || !existsSync(passwordFile)) {
    rmSync(file, { force: true });
    writeFileSync(passwordFile, randomBytes(24).toString("base64url"), { mode: 0o600 });
    own();
    await chain(["account", "create", ...walletFlags(chain.folder, "new-wallet.json", "new-wallet-password")], { write: true });
  }
}

/** Makes the new wallet the one that pays. */
export function useNewWallet(secrets) {
  const [file, passwordFile] = newWallet(secrets);
  renameSync(passwordFile, path.join(secrets, "keystore-password"));
  renameSync(file, path.join(secrets, "keystore.json"));
}

/** Makes a wallet, and doesn't let it be used until its owner has a copy. One left from a run that stopped is shown again. */
export async function makeWallet({ chain, secrets, terminal: ask, own }) {
  await createWallet({ chain, secrets, own });
  const [file, passwordFile] = newWallet(secrets);
  const password = readFileSync(passwordFile, "utf8");
  say("\nSave these two in your password manager. Together they are your wallet:");
  say("without them the ETH is lost if this server is. Anyone who has both can take all of it, the reserve included.\n");
  say(`Wallet file\n${readFileSync(file, "utf8").trim()}\n`);
  say(`Password\n${password}\n`);
  while ((await ask.secret("Paste the password back from where you saved it: ")) !== password) say("That isn't it. Copy it from where you saved it, not from here.");
  // Clears the screen and what is above it, so the wallet isn't left in the terminal.
  process.stdout.write("\u001b[2J\u001b[3J\u001b[H");
  useNewWallet(secrets);
  tick("Wallet made and saved. Its key stays on this server.");
}

/** Takes a wallet someone already has: its file and password, given here and never to the console. */
async function takeWallet({ chain, secrets, terminal: ask, own }) {
  say("\nIts key has to stay on this server, because payments are signed without you. Use a wallet you keep only for this.");
  say("All the ETH in it is set aside for jobs once this is done, and you can take back what isn't spent.");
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

/** The files the wallet's programs share, and a way to run its tool. `tools` is as `installPayments` has it. */
async function open({ folder, rpcUrl, tools }) {
  const secrets = path.join(folder, "secrets");
  networkFiles(folder);
  const own = () => tools.save({ NETWORK_USER: networkUser(folder) });
  own();
  const rpcFile = path.join(secrets, "rpc-url");
  if (rpcUrl || !existsSync(rpcFile)) {
    if (!(await isArbitrumOne(rpcUrl ?? PUBLIC_RPC))) throw new Error("that RPC address isn't for Arbitrum One");
    writeFileSync(rpcFile, rpcUrl ?? PUBLIC_RPC, { mode: 0o600 });
    // The console reads the wallet's public figures through it too.
    if (rpcUrl) tools.save({ ARBITRUM_RPC_URL: rpcUrl });
    own();
  }
  const built = await working("Building the payment service", tools.compose(["build", "signer"]));
  if (!built.ok) throw new Error(`the payment service couldn't be built: ${lastLine(built.stderr)}`);
  const chain = chainTool({ image: tools.image, user: process.env.NETWORK_USER || tools.env().NETWORK_USER, secrets });
  return { secrets, own, chain, rpc: readFileSync(rpcFile, "utf8").trim() };
}

/** The address of the wallet that is there. */
function addressHere(secrets) {
  const keystore = path.join(secrets, "keystore.json");
  const address = addressIn(keystore);
  if (!address) throw new Error(`${keystore} doesn't say which address it is for, and the payment service refuses one that doesn't`);
  return address;
}

/** What the instance may spend before its owner has chosen, in dollars: the least the engine will start one with. */
export const FIRST_LIMIT_USD = "0.01";

/**
 * Makes the wallet, with its owner's help, then starts what pays from it and connects the instance to that, with the
 * bundle's own sign-in when `ownSignIn` says so. `tools` is
 * what the CLI already knows how to do: `env()` reads .env, `save(values)` writes to it, `livepeer(args)` runs another of
 * its commands, `compose(args)` runs Compose, and `image` is the signer's.
 */
export async function installPayments({ folder, rpcUrl, ownSignIn, tools }) {
  say("\nJobs are paid for in ETH, from a wallet on this server. Getting ready to make it. The first time takes a few minutes.");
  const { secrets, own, chain } = await open({ folder, rpcUrl, tools });
  const keystore = path.join(secrets, "keystore.json");
  if (!existsSync(keystore) || !existsSync(path.join(secrets, "keystore-password"))) {
    if (existsSync(keystore)) throw new Error(`${keystore} has no password beside it. Put it in ${path.join(secrets, "keystore-password")}, or move the wallet away to start again`);
    const questions = terminal();
    try {
      say("\nWhich wallet should pay for jobs?\n  1  Make a new one (recommended)\n  2  Use my own");
      let choice = "";
      while (!["1", "2"].includes(choice)) choice = (await questions.ask("1 or 2? (1) ")) || "1";
      await (choice === "1" ? makeWallet : takeWallet)({ chain, secrets, terminal: questions, own });
    } finally {
      questions.close();
    }
    // They were told that what is in it is set aside.
    writeFileSync(path.join(secrets, "set-aside"), SETTING_ASIDE, { mode: 0o600 });
    own();
  }
  const address = addressHere(secrets);
  tools.save({ BATTERIES_ONCHAIN_LISTENER: "true", PAYER_ADDRESS: address });
  say("\nThat's all it needs from you. Building and starting everything takes several minutes the first time.");
  const start = ["setup", "--network", ...(ownSignIn ? ["--identity"] : [])];
  for (const [about, args] of [["Building and starting", start], ["Connecting", ["connect-engine", "--grant-usd", FIRST_LIMIT_USD]], ["Finishing", start]]) {
    const done = await working(about, tools.livepeer(args));
    if (!done.ok) throw new Error(done.error);
  }
  tick("Everything is running");
}

/** Takes unspent ETH back to the wallet. The network makes everyone wait before it lets go, so this is run twice. */
async function withdraw({ chain, address, terminal: ask, stop }) {
  const held = await escrowOf(chain, address);
  const total = held.deposit + held.reserve;
  if (total === 0n) {
    say("Nothing is set aside for jobs, so there is nothing to take back.");
    return;
  }
  const by = (roundsLeft) => readyAt(roundsLeft).toLocaleString("en", { weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });
  if (held.withdrawRound === 0n) {
    say(`${eth(total)} ETH is set aside for jobs: ${eth(held.deposit)} to spend and ${eth(held.reserve)} in reserve.`);
    say("Taking it back takes about two days, and this instance can't run jobs from now until you start payments again.");
    if (!/^y/i.test(await ask.ask("Take it all back? (y/N) "))) return;
    // First, or what comes back would be set aside again.
    await stop();
    await chain(["ticketbroker", "unlock", "--submit", ...wallet()], { online: true });
    tick(`Asked for it back. Run this again to finish, by ${by((await escrowOf(chain, address)).withdrawRound - (await roundNow(chain)))}. Your console shows the date too.`);
    return;
  }
  await stop();
  const left = held.withdrawRound - (await roundNow(chain));
  if (left > 0n) {
    say(`Not yet. It's ready by ${by(left)}. Run this again then.`);
    return;
  }
  await chain(["ticketbroker", "withdraw", "--submit", ...wallet()], { online: true });
  tick(`${eth(total)} ETH is back in your wallet, ${address}`);
  say("To move it on, open the wallet in an app such as MetaMask with the wallet file and password you saved, and send it from there.");
}

/** Says what the wallet has, and sets ETH aside again if that was turned off to take it back. */
async function standing({ chain, rpc, address, terminal: ask, on, start }) {
  const [balance, held] = [await balanceOf(rpc, address), await escrowOf(chain, address)];
  if (!on) {
    const asked = held.withdrawRound !== 0n && held.deposit + held.reserve > 0n;
    say(asked ? "You asked for your ETH back. Starting payments again stops that, once there is ETH to set aside." : "ETH in this wallet isn't being set aside for jobs.");
    if (/^n/i.test(await ask.ask("Set it aside from now on? (Y/n) "))) return;
    await start();
    tick("ETH in your wallet is set aside for jobs again");
    say("If you asked for it back in the console too, press Start payments again on its Funding page.");
  }
  say(`For jobs: ${eth(held.deposit)} ETH, and ${eth(held.reserve)} ETH in reserve. In the wallet: ${eth(balance)} ETH.`);
  if (on && held.withdrawRound !== 0n && held.deposit + held.reserve > 0n) {
    say("You asked for your ETH back in the console. To run jobs again, press Start payments again on its Funding page.");
    return;
  }
  const parts = toSetAside({ balance, reserve: held.reserve });
  say(parts ? "What is in the wallet is ready for jobs in a few seconds." : `To add money, send ETH on Arbitrum One to\n${address}\nIt is added by itself, and jobs can spend it.`);
}

/** `livepeer clearinghouse`, and with `withdraw`, on an instance whose payments are set up. */
export async function clearinghouse({ action, folder, rpcUrl, tools }) {
  const { secrets, chain, rpc } = await open({ folder, rpcUrl, tools });
  const flag = path.join(secrets, "set-aside");
  const address = addressHere(secrets);
  // Written in place: the container is given this file and not its folder. Stopping it as well means nothing it had begun is half done.
  const service = async (args) => {
    const done = await tools.compose(args);
    if (!done.ok) throw new Error(`the wallet's service didn't answer: ${lastLine(done.stderr)}`);
  };
  const stop = async () => {
    writeFileSync(flag, "off");
    await service(["stop", "wallet"]);
  };
  const start = async () => {
    writeFileSync(flag, SETTING_ASIDE);
    await service(["up", "-d", "--no-deps", "wallet"]);
  };
  const questions = terminal();
  try {
    await (action === "withdraw" ? withdraw({ chain, address, terminal: questions, stop }) : standing({ chain, rpc, address, terminal: questions, on: readFileSync(flag, "utf8").trim() === SETTING_ASIDE, start }));
  } finally {
    questions.close();
  }
}
