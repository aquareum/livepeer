#!/usr/bin/env node
/**
 * livepeer setup | doctor | update | updates | upgrade | clearinghouse | cards | invite-operator | connect-engine | grant-names | backup | move | restore
 *
 * Non-interactive, safe to run twice, JSON on request. Exit codes:
 *   0 ok · 1 doctor found problems · 2 bad usage · 3 invalid config · 4 Docker unavailable
 *   5 the bundle failed to start · 6 the health check did not pass · 7 the engine refused or was unreachable
 */
import { spawnSync } from "node:child_process";
import { createPrivateKey, randomBytes } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { parseArgs } from "node:util";
import { fileURLToPath } from "node:url";

import { askForKey, writeKey } from "../lib/cards.mjs";
import { FIRST_LIMIT_USD, clearinghouse, installPayments, run, terminal } from "../lib/clearinghouse-setup.mjs";
import { grantNames, keycloakIssuer, namesReadable } from "../lib/identity-names.mjs";
import { MOVED, alreadyHere, pack, unlock, unpack } from "../lib/move.mjs";
import { networkFiles, networkUser } from "../lib/network-files.mjs";
import { LINK_HOURS, operatorLink } from "../lib/operator-link.mjs";
import { UpdateStopped, cutOff, listen, updater } from "../lib/update.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const CONFIG_PKG = path.join(ROOT, "packages/config");
/** Whether this runs in the helper that updates the bundle, on its network and not on the server's own. */
const INSIDE = process.env.LIVEPEER_INSIDE === "1";
const EXIT = { ok: 0, problems: 1, usage: 2, config: 3, docker: 4, start: 5, health: 6, engine: 7 };
const PRESETS = ["full", "headless"];
/** Who may make an account: anyone, people an operator invites, or only the team. */
const SIGN_UP = ["open", "invite", "closed"];
/** Whether the instance charges people for what they run: "merchant" if it does, "owner" if whoever runs it pays. */
const MODES = ["owner", "merchant"];
/** Where the clearinghouse admin token is kept when the console is not to have it. Git-ignored, like .env. */
const ADMIN_TOKEN_FILE = ".env.clearinghouse-admin";

const USAGE = `livepeer <command> [options]

Commands
  setup             Set the instance up and start it. In a terminal, a new one gets everything it needs to run real jobs, a wallet included; with --json or --mock-only it runs on sample data
  doctor            Check config, keys, engine and provider; say what to fix
  update            Move to the newest published version: waits until no video is being made, backs up, and goes back by itself if the new version doesn't start
  updates on        Let an owner update from the console. Starts a helper that controls Docker, so it can change anything on this server. "updates off" stops it
  upgrade           Move the app and its pinned engine to this checkout's release, then restart
  clearinghouse     Say what the wallet that pays for jobs has, and start payments again after taking ETH back. On an instance that runs on sample data, make that wallet and move to real jobs
  clearinghouse withdraw  Take unspent ETH back to its wallet
  cards             Take customers' cards: asks for your Stripe key, then sets up the rest and starts selling. Needs an instance that runs real jobs
  cards status      Say whether cards are being taken, and what came of the latest payments
  invite-operator   Print a link that makes whoever opens it an owner of the instance, once
  connect-engine    Give the instance its place on the engine: its grant, and the keys it reads and writes with
  grant-names       Let the console read people's names and emails from Keycloak (setup and upgrade do this for the bundle's own)
  backup            Put everything this instance keeps, its wallet included, in one file that only your password opens. It stops for as long as that takes
  move              The same file, for opening on another machine: this copy stays off afterwards, so that two never spend from one wallet
  restore <file>    Open such a file where nothing is set up yet, and start it. --domain gives it a new address

Options
  --preset <full|headless>   Preset to start from (setup; default: full)
  --config <file>            Use this instance config instead of a preset (setup)
  --mode <owner|merchant>    Whether people are charged for what they run: merchant if they are, owner if you pay for everything (setup; asked in a terminal, else owner, or what the config says)
  --sign-up <open|invite|closed>  Who may make an account: anyone, people you invite, or only your team (setup; default: invite, or closed with --preset headless, or what the config says). open needs --mode merchant
  --mock-only                Run on sample data, with no engine and no wallet (setup)
  --network                  Also start the engine, payment provider and signer (setup, upgrade)
  --identity                 Also start the bundle's own sign-in (Keycloak) and point the instance at it (setup; kept on afterwards)
  --domain <name>            The address people will reach it at, such as video.example.com (setup; asked in a terminal, else what the config says)
  --no-start                 Write files but don't start containers (setup)
  --port <n>                 Port for the app (setup; default: 3000)
  --dir <path>               Instance directory (default: the repository root)
  --url <address>            The instance's public address (invite-operator; default: its domain, or localhost)
  --identity-url <address>   Where this machine reaches Keycloak, up to /realms (grant-names; default: the bundle's own, or the config's issuer)
  --admin-user <name>        Keycloak's admin (grant-names; default: admin). Its password is read from IDENTITY_ADMIN_PASSWORD
  --rpc-url <address>        An Arbitrum One RPC address of your own (setup, clearinghouse; default: Arbitrum's public one, which limits how often it is asked)
  --grant-usd <amount>       What the instance's grant starts with, in US dollars (connect-engine)
  --name <name>              The grant's name (connect-engine; default: the instance's name)
  --engine-url <address>     Where this machine reaches the engine (connect-engine; default: the bundle's own)
  --admin-token-stdin        Read a clearinghouse admin token from stdin, instead of asking the bundle's engine for one (connect-engine)
  --host-top-up              Keep the clearinghouse admin token in a file beside .env, where the app can't read it: the grant is then topped up on the host, not in the console (connect-engine)
  --to <version>             The version to move to (update; default: the newest)
  --now                      Don't wait for videos being made, which are then lost (update)
  --build-only               Build this checkout's release and start nothing (upgrade)
  --built                    Start what --build-only made, without building again (upgrade)
  --out <file>               Where to write the file (backup, move; default: a dated name in the instance directory)
  --password-stdin           Read the file's password from stdin, instead of asking (backup, move, restore)
  --undo                     Let a copy that was moved start again (move). Only when the new one is off for good
  --yes                      Say yes to what a terminal would ask (move, restore)
  --json                     Machine-readable output
  -h, --help                 Show this help`;

function fail(code, message, json) {
  if (json) process.stdout.write(`${JSON.stringify({ ok: false, error: message, exitCode: code })}\n`);
  else process.stderr.write(`error: ${message}\n`);
  process.exit(code);
}

function readJson(file) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/**
 * Validates a config against the schema. A fresh checkout has no node_modules, so when the
 * schema validator isn't installed this falls back to checking the required shape; the app
 * validates in full when it starts, and `doctor` reports what it finds.
 */
async function validate(config) {
  const schema = readJson(path.join(CONFIG_PKG, "schema/instance.schema.json"));
  let Ajv;
  try {
    ({ Ajv } = await import("ajv"));
  } catch {
    const issues = [];
    if (typeof config !== "object" || config === null || Array.isArray(config)) return ["/ must be an object"];
    if (typeof config.name !== "string" || config.name === "") issues.push("/name must be a non-empty string");
    const surfaces = config.surfaces;
    if (typeof surfaces !== "object" || surfaces === null) issues.push("/surfaces is required");
    else for (const key of schema.properties.surfaces.required) if (typeof surfaces[key] !== "boolean") issues.push(`/surfaces/${key} must be true or false`);
    for (const key of Object.keys(config)) if (!(key in schema.properties)) issues.push(`/ must NOT have additional properties ("${key}")`);
    return issues.length > 0 ? issues : modeIssues(config);
  }
  const ajv = new Ajv({ allErrors: true, strict: false, formats: { uri: true } });
  const check = ajv.compile(schema);
  if (check(config)) return modeIssues(config);
  return (check.errors ?? []).map((error) => `${error.instancePath || "/"} ${error.message}`);
}

/** What is wrong with the mode a config names: the same rule as packages/config/src/mode.ts. */
function modeIssues(config) {
  const mode = config.payments?.mode;
  if (!mode || signUpOf(config) !== "open") return [];
  if (mode === "owner") return ['/auth/signUp can\'t be "open" while payments.mode is "owner": anyone could sign up and spend your money. Use "invite" or "closed"'];
  if (!config.surfaces.app) return ['/auth/signUp can\'t be "open" with Studio off: people would have nowhere to sign in to. Turn Studio on (surfaces.app), or use "invite" or "closed"'];
  return [];
}

function parseEnv(text) {
  const values = {};
  for (const line of text.split("\n")) {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/.exec(line);
    if (match) values[match[1]] = match[2].replace(/^["']|["']$/g, "");
  }
  return values;
}

/** Sets keys in an env file's text, keeping comments, order and any value already set. */
function mergeEnv(text, updates, { overwrite = [] } = {}) {
  const lines = text === "" ? [] : text.replace(/\n$/, "").split("\n");
  const seen = new Set();
  const changed = [];
  const next = lines.map((line) => {
    const match = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (!match || !(match[1] in updates)) return line;
    const key = match[1];
    seen.add(key);
    if (match[2] !== "" && !overwrite.includes(key)) return line;
    if (match[2] === updates[key]) return line;
    changed.push(key);
    return `${key}=${updates[key]}`;
  });
  for (const [key, value] of Object.entries(updates)) {
    if (seen.has(key)) continue;
    next.push(`${key}=${value}`);
    changed.push(key);
  }
  return { text: `${next.join("\n")}\n`, changed };
}

function release() {
  const config = readJson(path.join(ROOT, "release.config.json"));
  // A repository named without an owner is the organisation's own, so the organisation stays in one value.
  const repository = (name) => (name.includes("/") ? name : `${config.org}/${name}`);
  return {
    REGISTRY: config.registry,
    ORG: config.org,
    APP_VERSION: config.version,
    ENGINE_REPO: repository(config.engine.repo),
    ENGINE_REF: config.engine.ref,
    PROVIDER_REPO: repository(config.provider.repo),
    PROVIDER_REF: config.provider.ref,
    SIGNER_REPO: repository(config.signer.repo),
    SIGNER_REF: config.signer.ref,
    IDENTITY_IMAGE: config.identity.image,
    IDENTITY_VERSION: config.identity.version,
    // Empty where this isn't a git checkout: the console then can't say how old it is (docs/updates.md).
    APP_COMMIT: (spawnSync("git", ["rev-parse", "HEAD"], { cwd: ROOT, encoding: "utf8" }).stdout ?? "").trim(),
    // The list discovery is given, in its order: its log only says which place in it didn't answer.
    GPU_OPERATORS: [...(/^Nodes = \[([^\]]*)\]/m.exec(readFileSync(path.join(ROOT, "deploy/config/discovery.toml"), "utf8"))?.[1] ?? "").matchAll(/^\s*"([^"]+)"/gm)].map(([, address]) => address).join(","),
  };
}

function composeArgs(dir, args, { network = false, identity = false } = {}) {
  const base = ["compose", "-f", path.join(ROOT, "deploy/compose.yaml"), "--env-file", path.join(dir, ".env")];
  if (network) base.push("--profile", "network");
  if (identity) base.push("--profile", "identity");
  if (takesCards(dir)) base.push("--profile", "cards");
  if (updatesFromConsole(dir)) base.push("--profile", "updates");
  return [...base, ...args];
}

function compose(dir, args, { network = false, identity = false, capture = false } = {}) {
  return spawnSync("docker", composeArgs(dir, args, { network, identity }), {
    cwd: dir,
    encoding: "utf8",
    stdio: capture ? "pipe" : "inherit",
    env: { ...process.env, INSTANCE_DIR: dir },
  });
}

/** Where the network's credentials and the wallet are kept. Compose reads the same variable. */
const networkFolder = () => path.resolve(process.env.NETWORK_DIR || path.join(ROOT, "deploy"));

/**
 * Makes the credentials the engine, payment provider and signer share. Never prints a value. The account the services read them as goes in .env.
 */
function prepareNetwork(dir, json, say) {
  const folder = networkFolder();
  const envFile = path.join(dir, ".env");
  let files;
  try {
    files = networkFiles(folder);
    const env = mergeEnv(readFileSync(envFile, "utf8"), { NETWORK_USER: networkUser(folder) }, { overwrite: ["NETWORK_USER"] });
    writeFileSync(envFile, env.text, { mode: 0o600 });
  } catch (error) {
    fail(EXIT.config, error.message, json);
  }
  say(`network credentials ${files.made.length > 0 ? `made (${files.made.join(", ")}). Back them up with .env` : "kept"}`);
  return files;
}

/** The signer can't start without what only the person has, so this says so before anything is built. */
const stillNeeded = (missing) => `the network needs what only you have:\n${missing.map(({ file, holds }) => `  ${file}: ${holds}`).join("\n")}\nAdd ${missing.length === 1 ? "it" : "them"}, then run this again`;

/** Why Docker can't be used here, or null when it can: the plugin may be there with nothing running behind it. */
function dockerProblem() {
  if (spawnSync("docker", ["compose", "version"], { stdio: "ignore" }).status !== 0) return "Docker with the Compose plugin is required. Install it, then run this again.";
  if (spawnSync("docker", ["info"], { stdio: "ignore" }).status !== 0) return "Docker is installed but isn't answering. Start it (on a Mac or Windows, open Docker Desktop), then run this again. If it is running, this account may not be allowed to use it.";
  return null;
}

function needDocker(json) {
  const problem = dockerProblem();
  if (problem) fail(EXIT.docker, problem, json);
}

/** Whether the app has fallen over so often since it was started that it won't come up. */
function appKeepsFalling(dir, services) {
  const id = compose(dir, ["ps", "--all", "--quiet", "app"], { ...services, capture: true }).stdout?.trim();
  return Boolean(id) && Number(spawnSync("docker", ["inspect", "--format", "{{.RestartCount}}", id], { encoding: "utf8" }).stdout) >= 3;
}

async function waitForHealth(url, seconds, hopeless = () => false) {
  const deadline = Date.now() + seconds * 1000;
  let last = "no response";
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(3000) });
      if (response.ok) return { ok: true, body: await response.json() };
      last = `HTTP ${response.status}`;
    } catch (error) {
      last = error.cause?.code ?? error.message;
    }
    if (hopeless()) return { ok: false, detail: "it stopped each time it was started" };
    await new Promise((resolve) => setTimeout(resolve, 1500));
  }
  return { ok: false, detail: last };
}

/** What the bundle's one-shot migrate service last reported: {applied, total}, or null when it said nothing. */
function migrations(dir) {
  const logs = compose(dir, ["logs", "--no-log-prefix", "migrate"], { capture: true });
  const line = (logs.stdout ?? "").trim().split("\n").findLast((entry) => entry.startsWith("{"));
  try {
    return line ? JSON.parse(line) : null;
  } catch {
    return null;
  }
}

/**
 * The bundle's own object storage (Garage) needs four secrets: the node's RPC secret and admin token, and the
 * id and secret of the key the app signs with, in the shapes Garage takes. One already in .env is kept.
 */
const storageSecrets = () => ({
  STORAGE_RPC_SECRET: randomBytes(32).toString("hex"),
  STORAGE_ADMIN_TOKEN: randomBytes(32).toString("base64url"),
  STORAGE_ACCESS_KEY_ID: `GK${randomBytes(12).toString("hex")}`,
  STORAGE_SECRET_KEY: randomBytes(32).toString("hex"),
});

/** Why `up` failed, in one line. A failed migration or storage step is worth naming: the app won't start on either. */
function startFailure(dir, up) {
  const storage = compose(dir, ["ps", "--all", "--format", "json", "storage-init"], { capture: true });
  if (/"ExitCode":\s*[1-9]/.test(storage.stdout ?? "")) {
    const logs = compose(dir, ["logs", "--no-log-prefix", "--tail", "1", "storage-init"], { capture: true });
    return `the bundle's file storage could not be prepared, so the app was not started${logs.stdout?.trim() ? ` (${logs.stdout.trim()})` : ""}`;
  }
  const states = compose(dir, ["ps", "--all", "--format", "json", "migrate"], { capture: true });
  if (/"ExitCode":\s*[1-9]/.test(states.stdout ?? "")) {
    const logs = compose(dir, ["logs", "--no-log-prefix", "--tail", "1", "migrate"], { capture: true });
    return `the database migration failed, so the app was not started${logs.stdout?.trim() ? ` (${logs.stdout.trim()})` : ""}`;
  }
  const port = /:(\d+)(?:\/tcp)?: (?:bind: )?(?:address already in use|port is already allocated)|:(\d+) failed: port is already allocated/.exec(up.stderr ?? "")?.slice(1).find(Boolean);
  if (port) {
    const env = parseEnv(readFileSync(path.join(dir, ".env"), "utf8"));
    // Sign-in is made for one address the first time it starts, port included, so with it the port stays.
    const move = port === (env.APP_PORT || "3000") && !hasIdentity(env) ? `, or choose another port: livepeer setup --port ${port === "3210" ? "3211" : "3210"}` : "";
    return `port ${port} is already in use by another program on this computer. Close that and run this again${move}`;
  }
  return `docker compose up failed${up.stderr ? `: ${up.stderr.trim().split("\n").pop()}` : ""}`;
}

/** The realm and client the bundle's own sign-in is built with (deploy/images/identity/realm.json). */
const IDENTITY_REALM = "livepeer";
const IDENTITY_CLIENT = "livepeer";

/** Said by setup and doctor about an instance on a live engine that names no identity provider. */
const NO_SIGN_IN = "no sign-in service is connected, so nobody can sign in. The test sign-in works only on sample data";
const SIGN_IN_FIX = 'Run: livepeer setup --identity for the bundle\'s own, or set auth.provider to "oidc" with its issuer and client id in instance.config.json, and OIDC_CLIENT_SECRET in .env';

/** An instance runs the bundle's own sign-in once setup has said where it is. */
const hasIdentity = (env) => Boolean(env.IDENTITY_URL);

/**
 * Where the bundle's own sign-in is reached. On a server it shares the instance's domain, under /identity.
 * On this machine it is a `.localhost` name, which a browser sends here and the app finds on the bundle's
 * network.
 */
function identityAddress(config, port) {
  return config?.domain ? `https://${config.domain}/identity` : `http://identity.localhost:${port}/identity`;
}

/**
 * How the bundle's own sign-in pages look, from the instance's config: its square mark, at an address a
 * browser can load, whether the mark is drawn in the text colour, and its colour overrides. A mark the app
 * serves is named by its path, so it is given the app's address here. The values go into .env, which
 * Compose reads, so the JSON is on one line.
 */
function identityLook(config, appAddress) {
  const symbol = config?.logo?.symbol ?? "";
  return {
    IDENTITY_SYMBOL_URL: symbol.startsWith("/") ? `${appAddress}${symbol}` : symbol,
    IDENTITY_SYMBOL_TINT: config?.logo?.tint === false ? "false" : "true",
    IDENTITY_THEME: config?.theme ? JSON.stringify(config.theme) : "",
    // Where someone without an account can look: the app, or with no app the developer console's docs while
    // anyone may sign up. Nowhere otherwise.
    IDENTITY_BROWSE_URL: config?.surfaces?.app !== false ? `${appAddress}/` : developerConsole(config) && signUpOf(config) === "open" ? `${appAddress}/developers` : "",
  };
}

/** Who may make an account, as a config says it. One that doesn't say is open. */
const signUpOf = (config) => config?.auth?.signUp ?? "open";

/** The mode an instance runs in, where a config that names none is read as packages/config/src/mode.ts reads it. */
const modeOf = (config) => config?.payments?.mode ?? (config?.surfaces?.app || signUpOf(config) === "open" ? "merchant" : "owner");

/** The Stripe keys of an instance that sells, beside its .env and never in it: the app has no use for them. */
const CARDS_FILE = ".env.card-payments";
/** Where the app finds the bundle's own card payments. */
const BUNDLE_CARDS = "http://card-payments:8095";
const takesCards = (dir) => existsSync(path.join(dir, CARDS_FILE));
const TAKE_CARDS = "To take their cards, run in a terminal: ./livepeer cards";

/** Whether the helper that lets an owner update from the console was turned on. */
const updatesFromConsole = (dir) => parseEnv(existsSync(path.join(dir, ".env")) ? readFileSync(path.join(dir, ".env"), "utf8") : "").UPDATES_HELPER === "1";

const sells = (config) => modeOf(config) === "merchant";

/** Asks until the answer is one that `read` makes something of. */
async function ask(about, question, read) {
  const terminal = createInterface({ input: process.stdin, output: process.stdout });
  try {
    process.stdout.write(`${about}\n`);
    for (;;) {
      const answer = read((await terminal.question(`${question} `)).trim().toLowerCase());
      if (answer !== undefined) return answer;
    }
  } finally {
    terminal.close();
  }
}

/** Whether the person setting up will charge people. Enter is no. */
const askSelling = () => ask("You can change this later in the console, under Settings. Say no if you bill people in your own product.", "Will you charge people through this instance? (y/N)", (answer) => (["", "n", "no"].includes(answer) ? false : ["y", "yes"].includes(answer) ? true : undefined));

const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/;

/** The address people will reach it at, or null for this machine only. Sign-in is made for one address, so it is asked before that is. */
const askDomain = () => ask("\nIf a domain points at this server, type it, such as video.example.com. Press Enter to use this computer only.", "Domain:", (answer) => (answer === "" ? null : DOMAIN.test(answer) ? answer : undefined));

/** Where the app finds the bundle's own engine. */
const BUNDLE_ENGINE = "http://engine:8080";
/** An instance whose payments `setup` began and hasn't finished: on the bundle's engine, with no place on it yet. */
const unfinished = (env) => env.ENGINE_URL === BUNDLE_ENGINE && !env.ENGINE_ADMIN_TOKEN;
/** One whose wallet and network services are this bundle's, made by `setup`. */
const paysHere = (env) => env.ENGINE_URL === BUNDLE_ENGINE && Boolean(env.PAYER_ADDRESS);
const atTerminal = (json) => !json && Boolean(process.stdin.isTTY && process.stdout.isTTY);

/** The developer console, where people make keys, is served while the API or the MCP server is. */
const developerConsole = (config) => config?.surfaces?.api === true || config?.surfaces?.mcp === true;

/** Who the developer console is for, in `doctor`'s words. */
function developerConsoleLine(surfaces, signUp) {
  if (!developerConsole({ surfaces })) return "off, because the API and the MCP server are both off";
  const who = { closed: "the team", invite: "the team and people they invite", open: "anyone who signs in" }[signUp];
  return `on, for ${who} (sign-up is ${signUp})`;
}

/** Where the bundle's own sign-in is reached from this machine, whatever address it gives the public. */
const identityHere = (port) => `http://${INSIDE ? "identity" : "127.0.0.1"}:${port}/identity`;
/** Where the app is reached from here. */
const appHere = (env) => (INSIDE ? "http://app:3000" : `http://localhost:${env.APP_PORT || 3000}`);

/**
 * Makes sure the bundle's own sign-in lets the console read names and emails. A new realm already does; one made
 * by an earlier release is given what it lacks. Never fails a setup: the console says what is missing.
 */
async function ensureNames(env, say) {
  const granted = await grantNames({ base: identityHere(env.IDENTITY_PORT || 8180), realm: IDENTITY_REALM, clientId: IDENTITY_CLIENT, adminUser: "admin", adminPassword: env.IDENTITY_ADMIN_PASSWORD ?? "" });
  if (granted.ok) {
    say(granted.changed.length > 0 ? `the console can now read names and emails from sign-in (added: ${granted.changed.join(", ")})` : "the console can read names and emails from sign-in");
    return { readable: true, changed: granted.changed };
  }
  say(
    granted.reason === "admin_refused"
      ? "names and emails: Keycloak's first admin is no longer accepted, so this wasn't checked. If the console lists people by id, its Team or Customers page says how to fix it."
      : `names and emails: not set up (${granted.detail}). Run: livepeer doctor`,
  );
  return { readable: false, reason: granted.reason };
}

/** Waits for the bundle's own sign-in to answer for its realm, on this machine's side of its port. */
async function waitForIdentity(port, seconds) {
  const url = `${identityHere(port)}/realms/${IDENTITY_REALM}/.well-known/openid-configuration`;
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(3000) })).ok) return true;
    } catch {
      // Not listening yet.
    }
    await new Promise((resolve) => setTimeout(resolve, 2000));
  }
  return false;
}

async function setup(given) {
  let options = given;
  const { json } = options;
  const dir = path.resolve(options.dir ?? ROOT);
  let quiet = json;
  const say = (message) => quiet || process.stdout.write(`${message}\n`);

  if (options.preset && options.config) fail(EXIT.usage, "use --preset or --config, not both", json);
  const presetName = options.preset ?? "full";
  if (!options.config && !PRESETS.includes(presetName)) {
    fail(EXIT.usage, `unknown preset "${presetName}" (expected ${PRESETS.join(" or ")})`, json);
  }
  const signUp = options["sign-up"];
  if (signUp !== undefined && !SIGN_UP.includes(signUp)) {
    fail(EXIT.usage, `unknown --sign-up "${signUp}" (expected ${SIGN_UP.slice(0, -1).join(", ")} or ${SIGN_UP.at(-1)})`, json);
  }

  if (options.mode !== undefined && !MODES.includes(options.mode)) {
    fail(EXIT.usage, `unknown --mode "${options.mode}" (expected ${MODES.join(" or ")})`, json);
  }

  // Before any question is asked or file written: without Docker nothing here can be finished.
  if (!options["no-start"]) needDocker(json);

  // 1. Instance config: keep an existing file; otherwise write the preset or the given file.
  const configFile = path.join(dir, "instance.config.json");
  let configAction = "kept";
  let config;
  if (options.config) {
    const source = path.resolve(options.config);
    if (!existsSync(source)) fail(EXIT.config, `config file not found: ${source}`, json);
    config = readJson(source);
    configAction = existsSync(configFile) ? "replaced" : "written";
  } else if (existsSync(configFile)) {
    config = readJson(configFile);
  } else {
    const { $schema: _schema, ...preset } = readJson(path.join(CONFIG_PKG, "presets", `${presetName}.json`));
    config = preset;
    configAction = "written";
  }
  // .env is read here because the sign-in address below depends on a port it may name.
  const envFile = path.join(dir, ".env");
  const template = existsSync(envFile) ? readFileSync(envFile, "utf8") : readFileSync(path.join(ROOT, ".env.example"), "utf8");
  const current = parseEnv(template);

  if (options.domain !== undefined && !DOMAIN.test(options.domain)) fail(EXIT.usage, `--domain is a name such as video.example.com, with no https:// (got "${options.domain}")`, json);

  // Whether this instance sells is asked first, since it decides who may join. A new instance doesn't
  // unless someone says so: a person is asked once, and a script passes --mode. The preset isn't asked, because an
  // instance with no config file runs on it as it is, and those must not change.
  const isNew = configAction === "written" && !options.config;
  const asks = atTerminal(json) && !options["mock-only"] && !options.network && !options["no-start"];
  const mode = options.mode ?? (isNew && atTerminal(json) && !options.network && (await askSelling()) ? "merchant" : isNew ? "owner" : undefined);
  // A person setting up gets an instance that runs real jobs, or finishes one they began. Anything a script starts, and
  // anything asked to be on sample data, is on sample data.
  const real = asks && (existsSync(envFile) ? unfinished(current) : !current.ENGINE_URL);
  if (real || (paysHere(current) && !options["mock-only"])) options = { ...options, network: true };
  // Its own sign-in, unless it has another: the test one works only on sample data.
  if (real && !(config.auth?.provider === "oidc" && config.auth.oidc)) options = { ...options, identity: true };
  // They are told what they have to do and what was made for them, and not each file it was written to.
  quiet ||= real;
  const domain = options.domain ?? (real && isNew && !config.domain ? await askDomain() : null);
  if (domain && config.domain !== domain) {
    config = { ...config, domain };
    if (configAction === "kept") configAction = "updated (domain)";
  }

  // The bundle's own sign-in: asked for now, or already this instance's. Asking for it points the config
  // at it, unless the config already names an identity provider, which is then left as it is.
  const identity = options.identity || hasIdentity(current);
  const identityPort = String(current.IDENTITY_PORT || 8180);
  const identityUrl = current.IDENTITY_URL || identityAddress(config, identityPort);
  if (options.identity && config.auth?.provider !== "oidc") {
    config = { ...config, auth: { ...config.auth, provider: "oidc", oidc: { issuer: `${identityUrl}/realms/${IDENTITY_REALM}`, clientId: IDENTITY_CLIENT, methodParam: "kc_idp_hint", signInPage: "provider" }, methods: ["email", "passkey"] } };
    if (configAction === "kept") configAction = "updated (sign-in)";
    else if (configAction.startsWith("updated")) configAction = configAction.replace(")", ", sign-in)");
  }
  const haveEngine = Boolean(current.ENGINE_URL);
  const mockOnly = options["mock-only"] || (!haveEngine && !options.network);
  if (mode !== undefined && (config.payments?.mode !== mode)) {
    config = { ...config, payments: { ...config.payments, mode } };
    if (configAction === "kept") configAction = "updated (mode)";
    else if (configAction.startsWith("updated")) configAction = configAction.replace(")", ", mode)");
  }
  // Where the owner pays, nobody joins uninvited. Nor does anyone on a new instance that sells, until its prices
  // have been looked at: Home lists that as a step.
  if ((mode === "owner" || isNew) && signUp === undefined && signUpOf(config) === "open") config = { ...config, auth: { ...config.auth, signUp: "invite" } };
  // Who may make an account, when asked. Without the flag a new config has its preset's answer and an
  // existing one keeps its own.
  if (signUp !== undefined && config.auth?.signUp !== signUp) {
    config = { ...config, auth: { ...config.auth, signUp } };
    if (configAction === "kept") configAction = "updated (sign-up)";
    else if (configAction.startsWith("updated")) configAction = configAction.replace(")", ", sign-up)");
  }

  const issues = await validate(config);
  if (issues.length > 0) fail(EXIT.config, `instance config is invalid:\n  ${issues.join("\n  ")}`, json);
  mkdirSync(dir, { recursive: true });
  if (configAction !== "kept") writeFileSync(configFile, `${JSON.stringify(config, null, 2)}\n`);
  say(`instance.config.json ${configAction}`);
  say(sells(config) ? `selling: on. Customers pay for what they run, at your prices. Change it in the console, under Settings.${mockOnly || takesCards(dir) ? "" : ` ${TAKE_CARDS}.`}` : `selling: off. You pay for everything that runs here. Turn it on in the console, under Settings.`);
  say(`sign-up: ${signUpOf(config)}`);
  if (!mockOnly && !(config.auth?.provider === "oidc" && config.auth.oidc)) say(`sign-in: ${NO_SIGN_IN}. ${SIGN_IN_FIX}`);

  // 2. .env: generate what can be generated, never overwrite a value that is already set.
  const updates = {
    ...release(),
    SESSION_SECRET: randomBytes(32).toString("base64url"),
    // For the bundle's own Postgres. It goes into a connection address, so it must be safe in a URL.
    POSTGRES_PASSWORD: randomBytes(24).toString("base64url"),
    ...storageSecrets(),
    APP_PORT: String(options.port || current.APP_PORT || 3000),
    MOCK_ONLY: mockOnly ? "1" : "",
    ...(takesCards(dir) ? { CUSTOMER_PAYMENTS_URL: BUNDLE_CARDS, CARD_PAYMENTS_WEBHOOK_URL: `${publicAddress(config, options.port || current.APP_PORT)}/api/card-payments/webhook` } : {}),
    // What the bundle's own sign-in is made with the first time it starts. Each is kept once set.
    ...(identity
      ? {
          IDENTITY_URL: identityUrl,
          IDENTITY_PORT: identityPort,
          IDENTITY_APP_URL: publicAddress(config, options.port || current.APP_PORT),
          IDENTITY_NAME: config.name,
          IDENTITY_ADMIN_PASSWORD: randomBytes(24).toString("base64url"),
          OIDC_CLIENT_SECRET: randomBytes(32).toString("base64url"),
          ...identityLook(config, publicAddress(config, options.port || current.APP_PORT)),
        }
      : {}),
  };
  if (options.network && !haveEngine) updates.ENGINE_URL = BUNDLE_ENGINE;
  // A person setting up a new instance can update it from the console. A script asks for that with `updates on`.
  const turnedOn = isNew && atTerminal(json) && !options["no-start"];
  // One that has it is told again where everything is, since it may have been moved to another machine.
  const helper = turnedOn ? helperSettings(dir) : updatesFromConsole(dir) ? (helperSettings(dir) ?? { UPDATES_HELPER: "0" }) : null;
  if (helper) Object.assign(updates, helper);
  if (helper && turnedOn) process.stdout.write("Updates: an owner can install them from the console. The helper that does it controls Docker on this server. To turn it off: ./livepeer updates off\n");
  const pins = Object.keys(release());
  // How the sign-in pages look follows the config every time, unlike what the realm is made with.
  const look = identity ? Object.keys(identityLook(config, "")) : [];
  const merged = mergeEnv(template, updates, { overwrite: [...pins, ...look, ...(helper ? HELPER_FOLLOWS : []), "MOCK_ONLY", "CARD_PAYMENTS_WEBHOOK_URL", ...(options.port ? ["APP_PORT"] : [])] });
  writeFileSync(envFile, merged.text, { mode: 0o600 });
  say(`.env ${merged.changed.length > 0 ? `updated (${merged.changed.join(", ")})` : "unchanged"}`);
  if (mockOnly) say(`data: samples. To run real jobs, run in a terminal: ./livepeer clearinghouse.`);

  const port = parseEnv(merged.text).APP_PORT;
  const result = { ok: true, dir, preset: options.config ? null : presetName, config: configAction, env: merged.changed, mode: mockOnly ? "mock-only" : "live", payments_mode: modeOf(config), sign_up: signUpOf(config), url: `http://localhost:${port}`, started: false };

  if (options.network) {
    const { made, missing } = prepareNetwork(dir, json, say);
    result.network = { made, missing: missing.map(({ file }) => file) };
    if (missing.length > 0 && !options["no-start"] && !real) fail(EXIT.config, stillNeeded(missing), json);
    if (missing.length > 0 && !real) say(stillNeeded(missing));
  }

  // 3. Start the bundle and wait for the health check.
  let names = null;
  if (real) {
    await goReal(dir, options, json);
    printOwnerLink(dir, config);
    return;
  }
  if (!options["no-start"]) {
    const up = compose(dir, ["up", "-d", "--build"], { network: options.network, identity, capture: json });
    if (up.status !== 0) fail(EXIT.start, startFailure(dir, up), json);
    result.migrations = migrations(dir);
    if (result.migrations) say(`database migrated (migrations applied: ${result.migrations.applied})`);
    const health = await waitForHealth(`${result.url}/api/health`, 120);
    if (!health.ok) fail(EXIT.health, `the app did not become healthy at ${result.url}/api/health (${health.detail}). Run: livepeer doctor`, json);
    result.started = true;
    result.health = health.body;
    say(`ready at ${result.url}`);
    if (identity) {
      // Keycloak takes up to a minute the first time, while it builds its database and the realm.
      if (!(await waitForIdentity(identityPort, 180))) fail(EXIT.health, `sign-in did not become ready at ${identityUrl}. Run: docker compose -f deploy/compose.yaml logs identity`, json);
      say(`sign-in ready at ${identityUrl} (Keycloak; its console is at ${identityUrl}/admin, user "admin", password IDENTITY_ADMIN_PASSWORD in .env)`);
      names = await ensureNames(parseEnv(merged.text), say);
    }
  }
  if (identity) result.identity = { url: identityUrl, issuer: `${identityUrl}/realms/${IDENTITY_REALM}`, admin_console: `${identityUrl}/admin`, ...(names ? { names } : {}) };

  // 4. A new instance has nobody who can open its console, so setup prints the way in until someone has used it: a
  // first run that failed never got this far.
  if (merged.changed.includes("SESSION_SECRET") || result.health?.owner === "none") {
    const link = operatorLink({ secret: parseEnv(merged.text).SESSION_SECRET, origin: publicAddress(config, port) });
    result.owner_invitation = link;
    say(`first owner: open this link, sign in, and the console is yours. It works once, for ${LINK_HOURS} hours.\n  ${link.url}\n  For another later: livepeer invite-operator`);
  }
  if (json) process.stdout.write(`${JSON.stringify(result)}\n`);
}

/** The way into a new instance's console, and what to do there. */
function printOwnerLink(dir, config) {
  const env = parseEnv(readFileSync(path.join(dir, ".env"), "utf8"));
  const link = operatorLink({ secret: env.SESSION_SECRET, origin: publicAddress(config, env.APP_PORT) });
  process.stdout.write(`\nOpen this link to finish in your console. Make an account, and the console is yours. Then choose how much to spend and send the ETH for it.\n  ${link.url}\nIt works once, for ${LINK_HOURS} hours. For another: ./livepeer invite-operator\n`);
  if (config.domain) process.stdout.write(`${config.domain} has to reach this server over https first. deploy/templates/vps/Caddyfile does that with Caddy.\n`);
}

/** Makes the wallet and starts everything that real jobs need. */
async function goReal(dir, options, json) {
  needDocker(json);
  const { auth } = readJson(path.join(dir, "instance.config.json"));
  const tools = networkTools(dir);
  try {
    // Another provider of theirs keeps signing people in. The test sign-in can't: it works only on sample data.
    await installPayments({ folder: networkFolder(), rpcUrl: options["rpc-url"], ownSignIn: hasIdentity(tools.env()) || auth?.provider !== "oidc", tools });
  } catch (error) {
    fail(EXIT.start, `${error.message}. Run the same command again to carry on from here.`, json);
  }
}

async function probe(url, headers = {}) {
  try {
    const response = await fetch(url, { headers, signal: AbortSignal.timeout(5000) });
    return { status: response.status, body: await response.json().catch(() => null) };
  } catch (error) {
    return { status: 0, error: error.cause?.code ?? error.message };
  }
}

/** A variable that holds a whole file as base64 on one line, read back as text. Null when it isn't that. */
function fileFromBase64(value) {
  if (!/^[A-Za-z0-9+/=_-]+$/.test(value)) return null;
  const text = Buffer.from(value, "base64").toString("utf8");
  return text.includes("\uFFFD") || text.trim() === "" ? null : text;
}

function privateKey(pem) {
  try {
    return createPrivateKey(pem);
  } catch {
    return null;
  }
}

/**
 * Whether the instance can send alerts to operators' iPhones: the same reading as apps/web/lib/push. Alerts
 * are optional, so no credentials at all is fine; half-set or unreadable ones are not. Never prints a value.
 */
function alertsToIphone(env, config) {
  const [key, keyId, teamId] = [env.APNS_KEY, env.APNS_KEY_ID, env.APNS_TEAM_ID];
  if (!key && !keyId && !teamId) return { ok: true, detail: "not set up (optional)" };
  const missing = [!key && "APNS_KEY", !keyId && "APNS_KEY_ID", !teamId && "APNS_TEAM_ID"].filter(Boolean);
  if (missing.length > 0) return { ok: false, detail: `${missing.join(" and ")} missing` };
  if (!/^[A-Z0-9]{10}$/.test(keyId)) return { ok: false, detail: "APNS_KEY_ID isn't a 10-character key id" };
  if (!/^[A-Z0-9]{10}$/.test(teamId)) return { ok: false, detail: "APNS_TEAM_ID isn't a 10-character team id" };
  const pem = fileFromBase64(key);
  const parsed = pem ? privateKey(pem) : null;
  if (!parsed) return { ok: false, detail: "APNS_KEY isn't the .p8 file as base64" };
  if (parsed.asymmetricKeyType !== "ec" || parsed.asymmetricKeyDetails?.namedCurve !== "prime256v1") return { ok: false, detail: "APNS_KEY isn't an APNs authentication key (P-256)" };
  if (!config?.mobile?.ios?.bundleId) return { ok: false, detail: "an APNs key is set but mobile.ios.bundleId is not" };
  return { ok: true, detail: `key ${keyId} for ${config.mobile.ios.bundleId}` };
}

/**
 * The mail server alerts are emailed through, as the app reads it. Whether it accepts the instance is checked by
 * the app, on the console's System page; this says what is missing or can't be right. Never prints a value.
 */
function emailSettings(env) {
  const [host, port, user, password, from] = ["SMTP_HOST", "SMTP_PORT", "SMTP_USERNAME", "SMTP_PASSWORD", "EMAIL_FROM"].map((name) => env[name]?.trim());
  if (!host && !port && !user && !password && !from) return { ok: true, detail: "not set up (optional), so alerts aren't emailed" };
  const missing = [!host && "SMTP_HOST", !from && "EMAIL_FROM", user && !password && "SMTP_PASSWORD", password && !user && "SMTP_USERNAME"].filter(Boolean);
  if (missing.length > 0) return { ok: false, detail: `${missing.join(" and ")} missing` };
  if (!/^[A-Za-z0-9.:-]+$/.test(host)) return { ok: false, detail: "SMTP_HOST isn't a host name" };
  if (port && !(Number.isInteger(Number(port)) && Number(port) >= 1 && Number(port) <= 65535)) return { ok: false, detail: "SMTP_PORT isn't a port" };
  if (!/^[^\s@<>(),;:"\\[\]]+@[^\s@<>(),;:"\\[\]]+\.[^\s@<>(),;:"\\[\]]+$/.test(from)) return { ok: false, detail: "EMAIL_FROM isn't an email address" };
  return { ok: true, detail: `through ${host}` };
}

/** The webhook alerts are sent to, as the app reads it. Never prints a value. */
function webhookSettings(env) {
  const [address, secret] = [env.ALERT_WEBHOOK_URL?.trim(), env.ALERT_WEBHOOK_SECRET?.trim()];
  if (!address && !secret) return { ok: true, detail: "not set up (optional)" };
  if (!address) return { ok: false, detail: "ALERT_WEBHOOK_URL missing" };
  if (!URL.canParse(address) || !/^https?:$/.test(new URL(address).protocol)) return { ok: false, detail: "ALERT_WEBHOOK_URL isn't a web address" };
  const { host, hostname, protocol } = new URL(address);
  // Encrypted, unless it stays on this server or its own network. The app has the whole rule.
  const near = !hostname.includes(".") || /^(127|10|192\.168|169\.254|172\.(1[6-9]|2\d|3[01]))(\.\d+)+$/.test(hostname);
  if (protocol === "http:" && !near) return { ok: false, detail: "ALERT_WEBHOOK_URL has to start with https" };
  if (hostname === "hooks.slack.com") return { ok: true, detail: "to Slack" };
  if (!secret) return { ok: false, detail: "ALERT_WEBHOOK_SECRET missing" };
  const bytes = Buffer.from(/^whsec_([A-Za-z0-9+/]+={0,2})$/.exec(secret)?.[1] ?? "", "base64").length;
  if (bytes < 24 || bytes > 64) return { ok: false, detail: "ALERT_WEBHOOK_SECRET isn't whsec_ followed by 24 to 64 bytes in base64" };
  return { ok: true, detail: `to ${host}` };
}

/** The same for Android phones: the Firebase service account, and the project's public values in the config. */
function alertsToAndroid(env, config) {
  if (!env.FCM_SERVICE_ACCOUNT) return { ok: true, detail: "not set up (optional)" };
  const text = fileFromBase64(env.FCM_SERVICE_ACCOUNT);
  let account = null;
  try {
    account = text ? JSON.parse(text) : null;
  } catch {
    account = null;
  }
  if (!account || account.type !== "service_account" || typeof account.project_id !== "string" || typeof account.client_email !== "string" || typeof account.private_key !== "string") {
    return { ok: false, detail: "FCM_SERVICE_ACCOUNT isn't a service account's JSON file as base64" };
  }
  if (privateKey(account.private_key)?.asymmetricKeyType !== "rsa") return { ok: false, detail: "FCM_SERVICE_ACCOUNT's key isn't an RSA private key" };
  const firebase = config?.mobile?.android?.firebase;
  if (!firebase) return { ok: false, detail: "a service account is set but mobile.android.firebase is not" };
  if (firebase.projectId !== account.project_id) return { ok: false, detail: `the service account is for ${account.project_id}, the config names ${firebase.projectId}` };
  return { ok: true, detail: `project ${firebase.projectId}` };
}

async function doctor(options) {
  const dir = path.resolve(options.dir ?? ROOT);
  const checks = [];
  const add = (name, ok, detail, fix) => checks.push({ name, ok, detail, ...(ok || !fix ? {} : { fix }) });
  // Something the operator should have seen, which is theirs to decide. It never fails the checks.
  const warn = (name, detail) => checks.push({ name, ok: true, warning: true, detail });

  // Config
  const configFile = path.join(dir, "instance.config.json");
  let config = null;
  if (!existsSync(configFile)) {
    add("config", false, "instance.config.json not found", "Run: livepeer setup --preset full --no-start");
  } else {
    try {
      config = readJson(configFile);
      const issues = await validate(config);
      add("config", issues.length === 0, issues.length === 0 ? "valid" : issues.join("; "), `Fix the listed fields in ${configFile} (schema: packages/config/schema/instance.schema.json)`);
    } catch (error) {
      add("config", false, `not valid JSON: ${error.message}`, `Fix the syntax in ${configFile}`);
    }
  }

  if (config?.surfaces) {
    add("selling", true, `${sells(config) ? "on: customers pay for what they run, at your prices" : "off: you pay for everything that runs here"}${config.payments?.mode ? "" : " (payments.mode isn't set; taken from whether Studio is on)"}`);
  }

  // The console on phones signs operators in through an app named in the config, and only works beside the web console that manages its phones.
  if (config?.surfaces?.mobileConsole === true) {
    const named = Boolean(config.mobile?.ios?.bundleId || config.mobile?.android?.applicationId);
    const web = config.surfaces.console === true;
    add("console on phones", named && web, named && web ? "on; the team's phones are listed and revoked on the web console's System page" : !named ? "surfaces.mobileConsole is on but no phone app is named" : "surfaces.mobileConsole is on but the web console is off, so phones couldn't be revoked", !named ? `Set mobile.ios.bundleId or mobile.android.applicationId in ${configFile}, or set surfaces.mobileConsole to false` : `Set surfaces.console to true in ${configFile}, or set surfaces.mobileConsole to false`);
  }

  // Keys
  const envFile = path.join(dir, ".env");
  const env = { ...(existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {}), ...process.env };
  const mockOnly = env.MOCK_ONLY === "1" || env.MOCK_ONLY === "true";
  add("env file", existsSync(envFile), existsSync(envFile) ? ".env present" : ".env not found", "Run: livepeer setup --no-start");
  add("SESSION_SECRET", (env.SESSION_SECRET ?? "").length >= 32, (env.SESSION_SECRET ?? "") ? "set" : "missing", "Run: livepeer setup --no-start (generates one), or set a 32+ character value in .env");
  add("database address", Boolean(env.DATABASE_URL || env.POSTGRES_PASSWORD), env.DATABASE_URL ? "DATABASE_URL set" : env.POSTGRES_PASSWORD ? "the bundle's own Postgres" : "neither DATABASE_URL nor POSTGRES_PASSWORD is set", "Run: livepeer setup --no-start (generates POSTGRES_PASSWORD for the bundle's Postgres), or set DATABASE_URL in .env");
  // Sign-in through an identity provider: it has to answer, and call itself what the config calls it, or
  // every sign-in ends on "Sign-in didn't complete". The bundle's own is asked on this machine's side.
  if (config?.auth?.provider === "oidc" && config.auth.oidc) {
    const { issuer } = config.auth.oidc;
    const ours = hasIdentity(env) && issuer === `${env.IDENTITY_URL}/realms/${IDENTITY_REALM}`;
    const base = ours ? `http://127.0.0.1:${env.IDENTITY_PORT || 8180}/identity/realms/${IDENTITY_REALM}` : issuer.replace(/\/$/, "");
    let detail = "not reachable";
    let ok = false;
    try {
      const response = await fetch(`${base}/.well-known/openid-configuration`, { signal: AbortSignal.timeout(5000) });
      const said = response.ok ? (await response.json()).issuer : null;
      ok = said === issuer;
      detail = ok ? `${ours ? "the bundle's own (Keycloak)" : "the identity provider"} answers as ${issuer}` : said ? `the provider calls itself ${said}, and the config says ${issuer}` : `the provider answered ${response.status}`;
    } catch {
      // Reported as not reachable.
    }
    add("sign-in", ok, detail, ours ? "Start it: livepeer setup --identity. If it is running, IDENTITY_URL in .env and auth.oidc.issuer in the config must name the same address" : "Check auth.oidc.issuer in the config against the provider's own issuer address");
    if (ours || env.OIDC_CLIENT_SECRET) add("OIDC_CLIENT_SECRET", Boolean(env.OIDC_CLIENT_SECRET), env.OIDC_CLIENT_SECRET ? "set" : "missing", "Run: livepeer setup --identity (generates one)");
    // The admin's lists of people read names and emails from Keycloak, with the sign-in client.
    const keycloak = keycloakIssuer(issuer);
    if (ok && keycloak && env.OIDC_CLIENT_SECRET) {
      const readable = await namesReadable({ base: ours ? identityHere(env.IDENTITY_PORT || 8180) : keycloak.base, realm: keycloak.realm, clientId: config.auth.oidc.clientId, clientSecret: env.OIDC_CLIENT_SECRET });
      add("names and emails", readable.ok, readable.detail, ours ? "Run: livepeer grant-names" : "Run: livepeer grant-names with IDENTITY_ADMIN_PASSWORD set to a Keycloak admin's password, or follow How to fix on the console's Team or Customers page");
    }
  }

  // The test sign-in answers only on sample data, so on a live engine without a provider nobody can sign in.
  if (config && !mockOnly && !(config.auth?.provider === "oidc" && config.auth.oidc)) add("sign-in", false, NO_SIGN_IN, SIGN_IN_FIX);

  // Alerts to operators' phones go straight to Apple and Google with the publisher's own credentials.
  if (config?.surfaces?.mobileConsole === true) {
    const iphone = mockOnly ? { ok: true, detail: "recorded, not sent (mock-only mode)" } : alertsToIphone(env, config);
    const android = mockOnly ? { ok: true, detail: "recorded, not sent (mock-only mode)" } : alertsToAndroid(env, config);
    add("alerts to iPhone", iphone.ok, iphone.detail, "Set APNS_KEY (the .p8 file as base64 on one line: base64 -i AuthKey_XXXXXXXXXX.p8), APNS_KEY_ID and APNS_TEAM_ID in .env, and mobile.ios.bundleId in the config");
    add("alerts to Android", android.ok, android.detail, "Set FCM_SERVICE_ACCOUNT (the service account's JSON as base64 on one line) in .env, and mobile.android.firebase in the config from the same Firebase project");
  }
  const email = mockOnly ? { ok: true, detail: "recorded, not sent (mock-only mode)" } : emailSettings(env);
  add("email", email.ok, email.detail, "Set SMTP_HOST, SMTP_USERNAME, SMTP_PASSWORD and EMAIL_FROM in .env as your mail service gives them, and SMTP_PORT if it isn't 587");
  const webhook = mockOnly ? { ok: true, detail: "recorded, not sent (mock-only mode)" } : webhookSettings(env);
  add("alert webhook", webhook.ok, webhook.detail, "Set ALERT_WEBHOOK_URL in .env and, unless it is Slack's, ALERT_WEBHOOK_SECRET: whsec_ followed by what openssl rand -base64 32 prints");
  if (mockOnly) {
    add("engine keys", true, "not needed in mock-only mode");
  } else {
    for (const key of ["ENGINE_URL", "ENGINE_READER_TOKEN", "ENGINE_ADMIN_TOKEN"]) {
      add(key, Boolean(env[key]), env[key] ? "set" : "missing", `Set ${key} in .env, or set MOCK_ONLY=1 to run without the engine`);
    }
  }

  // Engine and provider
  let grant = null;
  if (mockOnly) {
    add("engine", true, "skipped (mock-only mode)");
    add("provider", true, "skipped (mock-only mode)");
  } else if (env.ENGINE_URL) {
    // The bundle's own answers to its name only inside the bundle. This is its port on this machine.
    const engine = env.ENGINE_URL === BUNDLE_ENGINE ? `http://127.0.0.1:${env.ENGINE_PORT || 8090}` : env.ENGINE_URL;
    const ready = await probe(new URL("/readyz", engine));
    const version = ready.body?.version ? ` (version ${ready.body.version})` : "";
    add("engine", ready.status === 200, ready.status === 200 ? `reachable${version}` : `not ready: ${ready.error ?? `HTTP ${ready.status}`}`, `Check that the engine is running at ${env.ENGINE_URL}. With the bundle: livepeer setup --network`);
    if (ready.status === 200 && env.ENGINE_READER_TOKEN) {
      const jobs = await probe(new URL("/v1/jobs?limit=1", engine), { authorization: `Bearer ${env.ENGINE_READER_TOKEN}` });
      add("reader token", jobs.status === 200, jobs.status === 200 ? "accepted" : `refused (HTTP ${jobs.status})`, "ENGINE_READER_TOKEN must be an auditor key issued by the engine");
    }
    if (ready.status === 200 && env.ENGINE_ADMIN_TOKEN) {
      // A tenant's own grant answers its admin and its reader, and refuses every other kind of key with 403.
      grant = await probe(new URL("/v1/clearinghouse/grant", engine), { authorization: `Bearer ${env.ENGINE_ADMIN_TOKEN}` });
      add("admin token", grant.status === 200, grant.status === 200 ? "accepted" : `refused (HTTP ${grant.status})`, "ENGINE_ADMIN_TOKEN must be a tenant admin key. A builder key or a clearinghouse admin key gets 403 here. Run: livepeer connect-engine");
      add("provider", grant.status === 200, grant.status === 200 ? "reachable through the engine" : "not verified (needs a working admin token)", "Fix the admin token first; then check the payment provider container is healthy");
    }
  }

  // The program that sets the wallet's ETH aside. It says what went wrong once, and then nothing until it goes right.
  if (!mockOnly && paysHere(env)) {
    const last = (compose(dir, ["logs", "--no-log-prefix", "--tail", "1", "wallet"], { network: true, capture: true }).stdout ?? "").trim().replace(/^\S+Z /, "");
    add("wallet", last !== "" && !last.startsWith("error: "), last === "" ? "nothing is setting aside the ETH that arrives" : last.replace(/^error: /, "the ETH that arrives isn't being set aside: "), last === "" ? "Run: livepeer setup" : "Your ETH is safe in the wallet, and this is tried again each minute. If it is about the RPC, use one of your own: livepeer clearinghouse --rpc-url <address>");
  }

  // App
  const appUrl = `http://localhost:${env.APP_PORT || 3000}/api/health`;
  const app = await probe(appUrl);
  // The app answers 503 when it is up but something it needs is not; its body says what.
  const answered = typeof app.body?.status === "string";
  add("app", app.status === 200, app.status === 200 ? `healthy (${app.body?.mode})` : answered ? `running but ${app.body.status}` : `not reachable at ${appUrl}`, answered ? "Fix the failing checks listed here, then run doctor again" : "Run: livepeer setup");

  // Whether someone signing in for the first time gets an engine key of their own. Without one they can run
  // nothing. The app is asked, since the grant can be chosen in the console as well as in the config.
  if (answered && !mockOnly && typeof app.body.new_accounts === "string") {
    const state = app.body.new_accounts;
    const detail = { set: "a starting budget is set", off: 'not given: payments.provider is not "batteries", so people who sign in work on sample data', none: "no starting budget is set, so people who sign in can't run jobs" }[state] ?? "could not be read";
    // Setup starts the instance with a cent. Until ETH has come there is nothing to give anyone, so nothing is wrong yet.
    const beforePaying = state === "none" && paysHere(env) && grant?.status === 200 && Number(grant.body?.total?.amount) <= Number(FIRST_LIMIT_USD);
    add("keys for new sign-ins", state === "set" || state === "off" || beforePaying, beforePaying ? "not yet: set up payments in the console, then choose a starting budget on its Funding page" : detail, "On the console's Funding page, choose an amount under Starting budget. Or set payments.newAccounts {grantId, allowanceUsd} in instance.config.json");
  }

  // The developer console, where people make keys: whether it is served and who can reach it. The running app
  // is asked first, since the admin's Settings page can change both; the config answers when it is down.
  const surfaces = (answered && app.body.surfaces) || config?.surfaces;
  if (surfaces) {
    const running = answered && SIGN_UP.includes(app.body.sign_up) ? app.body.sign_up : null;
    const signUp = running ?? signUpOf(config);
    const differs = running && config && running !== signUpOf(config) ? `. The console's Settings page set this; instance.config.json says ${signUpOf(config)}` : "";
    add("API pages", true, `${developerConsoleLine(surfaces, signUp)}${differs}`);
    if (!surfaces.app && signUp === "open" && developerConsole({ surfaces })) {
      warn("retired arrangement", "Studio is off and sign-up is open, so people sign in only to make keys. A later release will refuse this. Turn Studio on (surfaces.app), or set auth.signUp to invite or closed");
    }
    if (signUp === "open" && answered && app.body.new_accounts === "set") {
      warn("new accounts", "sign-up is open and a new account is given credit, so anyone who signs in can spend it");
    }
  }

  // Database: asked through the app, which is the only thing that can reach the bundle's Postgres.
  if (answered) {
    const database = app.body.database;
    add("database", database !== "unreachable", database === "unreachable" ? "not reachable from the app" : database === "embedded" ? "embedded: the app's own, kept in DATA_DIR (set DATABASE_URL to use a Postgres server)" : "reachable", env.DATABASE_URL ? "Check DATABASE_URL in .env and that the database accepts connections from the app" : "Check the bundle's Postgres: docker compose -f deploy/compose.yaml ps db");
    if (database === "ok" || database === "behind") {
      add("database schema", database === "ok", database === "ok" ? "has every migration this release expects" : "behind this release's migrations", "Run: livepeer upgrade (it applies the pending migrations before the app starts)");
    }
    // Files people upload: object storage through the S3 API, or the app's own disk when none is set.
    const storage = app.body.storage;
    if (storage) {
      add("file storage", storage.status === "ok", storage.status !== "ok" ? (storage.kind === "s3" ? "object storage can't be used: the bucket is missing, unreachable, or the key was refused" : "the app has no disk it can write files to") : storage.kind === "s3" ? "object storage, reachable" : "the app's own disk, in DATA_DIR (set S3_BUCKET to use object storage)", storage.kind === "s3" ? (env.S3_ENDPOINT ? "Check S3_BUCKET, S3_ENDPOINT, S3_REGION and the access key in .env. The System page in the console says which it is" : "Check the bundle's storage: docker compose -f deploy/compose.yaml ps storage storage-init") : "Set S3_BUCKET and the other S3_* values in .env, or give the app a writable DATA_DIR");
    }
    // Who owns the console. None is where every instance starts, so it is said and never fails the checks.
    if (app.body.owner === "set") add("instance owner", true, "set");
    else if (app.body.owner === "none") add("instance owner", true, env.ENGINE_ADMIN_TOKEN ? "none yet. Open the first-owner link setup printed, or run: livepeer invite-operator" : "none yet. Whoever signs in and opens /console first becomes the owner, until the engine admin token is set; or run: livepeer invite-operator");
    // Operators' alerts are sent by a round of checks each minute. With nothing running it, they are told nothing.
    if (app.body.alerts === "overdue") {
      add("alert checks", false, "nothing has run them in the last five minutes", env.CRON_SECRET ? "CRON_SECRET is set, so a scheduler has to call /api/cron/alerts every minute with it as a bearer token. Unset it on a host whose server stays running, and the server runs them itself" : "Check the app container's logs: its own timer should run them each minute");
    } else if (app.body.alerts === "running" || app.body.alerts === "starting") {
      add("alert checks", true, app.body.alerts);
    }
  }

  const ok = checks.every((check) => check.ok);
  if (options.json) {
    process.stdout.write(`${JSON.stringify({ ok, checks })}\n`);
  } else {
    for (const check of checks) {
      process.stdout.write(`${!check.ok ? "FAIL" : check.warning ? "warn" : "ok  "}  ${check.name.padEnd(18)} ${check.detail}\n`);
      if (check.fix) process.stdout.write(`      fix: ${check.fix}\n`);
    }
    process.stdout.write(ok ? "\nEverything checks out.\n" : "\nSome checks failed. Apply the fixes above and run doctor again.\n");
  }
  process.exit(ok ? EXIT.ok : EXIT.problems);
}

/** Where people reach the instance: its configured domain, or this machine. */
function publicAddress(config, port) {
  return config?.domain ? `https://${config.domain}` : `http://localhost:${port || 3000}`;
}

/**
 * Prints a link that makes whoever opens it and signs in an owner, once: for an instance nobody can get
 * into, or to add an owner without the console. Anyone holding the instance's SESSION_SECRET can make one,
 * which is no more than that secret already allows. On a host with no checkout (Vercel), run it here with
 * SESSION_SECRET in the environment and --url.
 */
async function inviteOperator(options) {
  const { json } = options;
  const dir = path.resolve(options.dir ?? ROOT);
  const envFile = path.join(dir, ".env");
  const env = existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {};
  const secret = process.env.SESSION_SECRET || env.SESSION_SECRET || "";
  if (secret.length < 32) fail(EXIT.usage, "no SESSION_SECRET of 32 or more characters, in the environment or in .env here. Run: livepeer setup", json);
  const configFile = path.join(dir, "instance.config.json");
  const origin = options.url ?? publicAddress(existsSync(configFile) ? readJson(configFile) : null, env.APP_PORT);
  if (!/^https?:\/\/[^\s/]+/.test(origin)) fail(EXIT.usage, `--url is the instance's address, such as https://video.example.com (got "${origin}")`, json);
  const link = operatorLink({ secret, origin });
  if (json) process.stdout.write(`${JSON.stringify({ ok: true, url: link.url, expires_at: link.expiresAt })}\n`);
  else process.stdout.write(`Open this link and sign in to become an owner of the instance. It works once, until ${link.expiresAt}.\n  ${link.url}\n`);
}

/** One call to the engine. Never prints a token: an error says the route and the engine's own words. */
async function engineCall(base, method, route, token, body) {
  let response;
  try {
    response = await fetch(new URL(route, base), {
      method,
      headers: { authorization: `Bearer ${token}`, ...(body ? { "content-type": "application/json" } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
      signal: AbortSignal.timeout(30_000),
    });
  } catch (error) {
    return { ok: false, status: 0, detail: `${method} ${route}: ${error.cause?.code ?? error.message}` };
  }
  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = null;
  }
  if (response.ok) return { ok: true, status: response.status, data };
  const said = data?.error ?? data?.detail ?? text.slice(0, 200);
  return { ok: false, status: response.status, detail: `${method} ${route} answered ${response.status}${said ? `: ${typeof said === "string" ? said : JSON.stringify(said)}` : ""}` };
}

/**
 * Gives the instance its place on an engine that has none for it yet: a tenant with its one grant, the
 * tenant admin key the instance writes with, and the auditor key it reads with. Writes them to .env and
 * prints none of them. Run again once they are there, it changes nothing.
 */
async function connectEngine(options) {
  const { json } = options;
  const dir = path.resolve(options.dir ?? ROOT);
  const envFile = path.join(dir, ".env");
  if (!existsSync(envFile)) fail(EXIT.usage, "no .env here. Run: livepeer setup --network", json);
  const env = parseEnv(readFileSync(envFile, "utf8"));
  const base = options["engine-url"] ?? `http://127.0.0.1:${env.ENGINE_PORT || 8090}`;

  if (env.ENGINE_ADMIN_TOKEN && env.ENGINE_READER_TOKEN) {
    const grant = await engineCall(base, "GET", "/v1/clearinghouse/grant", env.ENGINE_READER_TOKEN);
    if (!grant.ok) fail(EXIT.engine, `.env already has engine keys, and the engine did not accept them (${grant.detail}). Remove ENGINE_ADMIN_TOKEN and ENGINE_READER_TOKEN from .env to make new ones`, json);
    const result = { ok: true, connected: "already", tenant_id: grant.data.tenant_id, grant: { name: grant.data.name, total: grant.data.total, unallocated: grant.data.unallocated }, env: [] };
    if (json) process.stdout.write(`${JSON.stringify(result)}\n`);
    else process.stdout.write(`already connected: grant "${grant.data.name}", ${grant.data.total.amount} ${grant.data.total.currency} in all, ${grant.data.unallocated.amount} unallocated\n`);
    return;
  }

  const amount = options["grant-usd"];
  if (!amount || !/^\d+(\.\d{1,2})?$/.test(amount) || Number(amount) <= 0) {
    fail(EXIT.usage, "--grant-usd is what the instance's grant starts with, in US dollars, such as 50 or 12.50. It is the most the instance may give out, and the person who owns the wallet decides it", json);
  }
  const configFile = path.join(dir, "instance.config.json");
  const name = options.name ?? (existsSync(configFile) ? readJson(configFile).name : null) ?? "Livepeer";

  const ready = await probe(new URL("/readyz", base));
  if (ready.status !== 200) fail(EXIT.engine, `the engine is not ready at ${base} (${ready.error ?? `HTTP ${ready.status}`}). Start it with: livepeer setup --network`, json);

  // 1. A clearinghouse admin token: one kept from before, one handed over on stdin, or the engine's first.
  // An engine issues its first admin key once and refuses to issue another that way, so the token is always kept.
  const keptFile = path.join(dir, ADMIN_TOKEN_FILE);
  let admin = env.ENGINE_CLEARINGHOUSE_TOKEN || (existsSync(keptFile) ? readFileSync(keptFile, "utf8").trim() : "");
  if (!admin && options["admin-token-stdin"]) {
    admin = readFileSync(0, "utf8").trim();
    if (!admin) fail(EXIT.usage, "--admin-token-stdin was given and nothing came on stdin", json);
  }
  if (!admin) {
    needDocker(json);
    const issued = compose(dir, ["exec", "-T", "engine", "lpb", "bootstrap-admin", "--label", "livepeer connect-engine"], { network: true, capture: true });
    try {
      admin = JSON.parse(issued.stdout).token;
    } catch {
      admin = null;
    }
    if (issued.status !== 0 || !admin) {
      const said = (issued.stderr || issued.stdout || "no output").trim().split("\n").at(-1);
      const hint = /already exists/.test(issued.stdout + issued.stderr) ? `. It issues its first admin key once. Pass that key with --admin-token-stdin, or put it in .env as ENGINE_CLEARINGHOUSE_TOKEN` : "";
      fail(EXIT.engine, `the bundle's engine did not issue an admin token (${said})${hint}`, json);
    }
  }

  // 2. The tenant and its grant. The reference is the same every time, so a second try can't make a second tenant.
  const onboarded = await engineCall(base, "POST", "/v1/clearinghouse/tenants", admin, { name, amount: { amount, currency: "USD" }, operation_ref: "livepeer-instance-tenant" });
  if (!onboarded.ok) {
    const hint = onboarded.status === 403 ? ". The token must be a clearinghouse admin's" : onboarded.status === 404 ? ". The engine has no tenant desk: set LPB_BATTERIES_GRANTS_TOKEN for it (deploy/README.md)" : "";
    fail(EXIT.engine, `the engine did not make the instance's tenant (${onboarded.detail})${hint}`, json);
  }
  const tenant = onboarded.data.tenant_id;

  // 3. The tenant's admin key. A repeated onboarding answers without the token, which is shown once, so a new key is issued.
  let tenantAdmin = onboarded.data.admin_key?.token ?? null;
  if (!tenantAdmin) {
    const again = await engineCall(base, "POST", `/v1/clearinghouse/tenants/${encodeURIComponent(tenant)}/keys`, admin, { kind: "tenant_admin", actor_id: "livepeer-instance", label: name, operation_ref: `livepeer-instance-admin-${randomBytes(6).toString("hex")}` });
    if (!again.ok || !again.data?.token) fail(EXIT.engine, `the engine did not issue the instance's admin key (${again.detail ?? "no token in the answer"})`, json);
    tenantAdmin = again.data.token;
  }

  // 4. The key the console reads with.
  const reader = await engineCall(base, "POST", "/v1/clearinghouse/keys", tenantAdmin, { kind: "auditor", actor_id: "livepeer-console", label: `${name} console`, operation_ref: `livepeer-instance-reader-${randomBytes(6).toString("hex")}` });
  if (!reader.ok || !reader.data?.token) fail(EXIT.engine, `the engine did not issue the instance's reader key (${reader.detail ?? "no token in the answer"})`, json);

  // 5. Where the instance reads them. The app reaches the bundle's engine by its service name.
  const updates = {
    ENGINE_URL: env.ENGINE_URL || "http://engine:8080",
    ENGINE_ADMIN_TOKEN: tenantAdmin,
    ENGINE_READER_TOKEN: reader.data.token,
    ...(options["host-top-up"] ? {} : { ENGINE_CLEARINGHOUSE_TOKEN: admin }),
  };
  const merged = mergeEnv(readFileSync(envFile, "utf8"), updates, { overwrite: ["ENGINE_ADMIN_TOKEN", "ENGINE_READER_TOKEN"] });
  writeFileSync(envFile, merged.text, { mode: 0o600 });
  // Kept either way: in .env, where the console can top up the grant with it, or beside it, where only the host can.
  if (options["host-top-up"] && !env.ENGINE_CLEARINGHOUSE_TOKEN) writeFileSync(keptFile, admin, { mode: 0o600 });

  // 6. People's jobs are paid through the engine only once the config says so.
  const config = existsSync(configFile) ? readJson(configFile) : null;
  const setProvider = config !== null && config.payments?.provider !== "batteries";
  if (setProvider) writeFileSync(configFile, `${JSON.stringify({ ...config, payments: { ...config.payments, provider: "batteries" } }, null, 2)}\n`);

  const result = { ok: true, connected: "now", config: setProvider ? "updated (payments)" : "kept", tenant_id: tenant, grant: { name, total: { amount, currency: "USD" } }, env: merged.changed, top_up: options["host-top-up"] ? "host" : "console" };
  if (json) process.stdout.write(`${JSON.stringify(result)}\n`);
  else {
    process.stdout.write(`connected: grant "${name}" with ${amount} USD; .env updated (${merged.changed.join(", ") || "nothing new"})\n`);
    if (setProvider) process.stdout.write(`instance.config.json updated (payments.provider is "batteries")\n`);
    process.stdout.write("next: run livepeer setup --network, so the app starts with them\n");
    if (options["host-top-up"]) process.stdout.write(`the clearinghouse admin token is in ${ADMIN_TOKEN_FILE}, which the app does not read, so the grant can't be topped up in the console. Back that file up with .env\n`);
  }
}

/**
 * Lets the console read names and emails from Keycloak: the bundle's own by default, or the one the config's
 * issuer names, or the one at --identity-url. The admin's password comes from IDENTITY_ADMIN_PASSWORD, in .env
 * or the environment, and never from a flag.
 */
async function grantNamesCommand(options) {
  const { json } = options;
  const dir = path.resolve(options.dir ?? ROOT);
  const envFile = path.join(dir, ".env");
  const env = { ...(existsSync(envFile) ? parseEnv(readFileSync(envFile, "utf8")) : {}), ...process.env };
  const configFile = path.join(dir, "instance.config.json");
  const oidc = env.INSTANCE_CONFIG_JSON ? JSON.parse(env.INSTANCE_CONFIG_JSON).auth?.oidc : existsSync(configFile) ? readJson(configFile).auth?.oidc : null;
  const named = keycloakIssuer(oidc?.issuer);
  const ours = hasIdentity(env) && oidc?.issuer === `${env.IDENTITY_URL}/realms/${IDENTITY_REALM}`;
  const base = options["identity-url"]?.replace(/\/$/, "") ?? (ours ? identityHere(env.IDENTITY_PORT || 8180) : named?.base);
  if (!base) fail(EXIT.usage, "sign-in here isn't Keycloak, so there is nothing to grant. With Keycloak somewhere else, pass --identity-url.", json);
  const password = env.IDENTITY_ADMIN_PASSWORD || env.KC_BOOTSTRAP_ADMIN_PASSWORD;
  if (!password) fail(EXIT.usage, "set IDENTITY_ADMIN_PASSWORD to a Keycloak admin's password, in the environment or in .env", json);
  const granted = await grantNames({ base, realm: named?.realm ?? IDENTITY_REALM, clientId: oidc?.clientId ?? IDENTITY_CLIENT, adminUser: options["admin-user"] ?? "admin", adminPassword: password });
  if (!granted.ok) fail(EXIT.problems, `${granted.detail}${granted.reason === "admin_refused" ? ". Pass --admin-user with an admin's name and set IDENTITY_ADMIN_PASSWORD to their password, or follow How to fix on the console's Team or Customers page." : ""}`, json);
  if (json) process.stdout.write(`${JSON.stringify({ ok: true, changed: granted.changed })}\n`);
  else process.stdout.write(granted.changed.length > 0 ? `the console can now read names and emails from sign-in (added: ${granted.changed.join(", ")})\n` : "nothing to change: the console can already read names and emails from sign-in\n");
}

/** What setting up payments needs of this file: .env, Compose, and the commands it runs in turn. */
function networkTools(dir) {
  const envFile = path.join(dir, ".env");
  const env = () => parseEnv(readFileSync(envFile, "utf8"));
  const { REGISTRY, ORG, SIGNER_REF } = { ...release(), ...env() };
  const within = { cwd: dir, env: { INSTANCE_DIR: dir } };
  return {
    env,
    save: (values) => writeFileSync(envFile, mergeEnv(readFileSync(envFile, "utf8"), values, { overwrite: Object.keys(values) }).text, { mode: 0o600 }),
    image: `${REGISTRY}/${ORG}/livepeer-signer:${SIGNER_REF}`,
    compose: (args) => run("docker", ["compose", "-f", path.join(ROOT, "deploy/compose.yaml"), "--env-file", envFile, "--profile", "network", ...args], within),
    async livepeer(args) {
      const { ok, stdout, stderr } = await run(process.execPath, [fileURLToPath(import.meta.url), ...args, "--json", "--dir", dir], within);
      if (ok) return { ok };
      try {
        return { ok, error: JSON.parse(stdout.trim().split("\n").at(-1)).error };
      } catch {
        return { ok, error: stderr.trim().split("\n").at(-1) || "it stopped without saying why" };
      }
    },
  };
}

/** What the card payment service says of itself, or null while it isn't running. */
function cardsStanding(dir) {
  const asked = compose(dir, ["exec", "-T", "card-payments", "node", "card-payments.cjs", "status"], { capture: true });
  try {
    return asked.status === 0 ? JSON.parse(asked.stdout) : null;
  } catch {
    return null;
  }
}

/** What a person is told about it, one line for each thing. */
function sayCards(standing) {
  const webhook = { ready: "Stripe tells this instance about payments and refunds", by_hand: "Stripe uses the webhook you made", trying: "Stripe isn't telling this instance about payments yet. It is tried again every few minutes", off: "Stripe can't reach this instance, so payments arrive when the customer comes back, and refunds don't take credits back" }[standing.webhook];
  const { added, waiting, needs_person: stuck, last_added_at: last } = standing.payments;
  return [`Cards: on, with a ${standing.stripe === "live" ? "live key. Payments are real" : "test key. Nobody is charged"}`, `Webhook: ${webhook}`, `Payments added: ${added}${last ? `, the latest at ${last}` : ""}`, ...(waiting ? [`Still being added: ${waiting}`] : []), ...(stuck ? [`Need you: ${stuck}. docs/card-payments.md says how to see and retry them`] : [])].join("\n");
}

/** Takes customers' cards with the owner's Stripe account, or says how that is going (docs/card-payments.md). */
async function cardsCommand(options, action) {
  const { json } = options;
  if (action !== undefined && action !== "status") fail(EXIT.usage, `unknown "cards ${action}". Run: livepeer cards, or livepeer cards status`, json);
  const dir = path.resolve(options.dir ?? ROOT);
  const [envFile, configFile, keyFile] = [".env", "instance.config.json", CARDS_FILE].map((name) => path.join(dir, name));
  if (!existsSync(envFile) || !existsSync(configFile)) fail(EXIT.usage, "there is no instance here yet. Run: livepeer setup", json);

  if (action === "status") {
    if (!takesCards(dir)) fail(EXIT.problems, "cards aren't set up here. Run in a terminal: ./livepeer cards", json);
    needDocker(json);
    const standing = cardsStanding(dir);
    if (!standing) fail(EXIT.problems, "the card payment service isn't answering. Its log says why: docker compose -f deploy/compose.yaml --env-file .env --profile cards logs card-payments", json);
    process.stdout.write(json ? `${JSON.stringify({ ok: true, ...standing })}\n` : `${sayCards(standing)}\n`);
    return;
  }

  if (!atTerminal(json)) fail(EXIT.usage, "this asks for your Stripe key, so it needs a person at a terminal", json);
  if (!parseEnv(readFileSync(envFile, "utf8")).ENGINE_ADMIN_TOKEN) fail(EXIT.usage, "this instance runs on sample data, where nobody pays. Run ./livepeer clearinghouse first", json);
  needDocker(json);
  const config = readJson(configFile);
  const lines = terminal();
  let answer;
  try {
    answer = await askForKey({ terminal: lines, say: (message) => process.stdout.write(`${message}\n`), sells: sells(config), reachable: Boolean(config.domain) });
  } finally {
    lines.close();
  }
  if (!answer) return void process.stdout.write("Nothing was changed.\n");
  writeKey(keyFile, answer.key);
  await setup({ ...options, mode: "merchant" });

  process.stdout.write("Connecting to Stripe...\n");
  let standing = null;
  for (let tries = 0; tries < 30 && (!standing || standing.webhook === "trying"); tries += 1) {
    if (tries) await new Promise((resolve) => setTimeout(resolve, 2000));
    standing = cardsStanding(dir);
  }
  if (!standing) fail(EXIT.health, "the card payment service didn't start. Its log says why: docker compose -f deploy/compose.yaml --env-file .env --profile cards logs card-payments", json);
  const env = parseEnv(readFileSync(envFile, "utf8"));
  const buy = `${publicAddress(config, env.APP_PORT)}/settings/plan`;
  process.stdout.write(`\n${sayCards(standing)}\n\n${answer.kind === "test" ? `Try it: buy credits here, with card 4242 4242 4242 4242, any later date and any three digits.\n  ${buy}\nThen run: ./livepeer cards status` : `Your customers buy credits here:\n  ${buy}`}\n`);
}

/** What there is to do with the wallet that pays for jobs, asking what only a person can say (docs/clearinghouse-setup.md). */
async function clearinghouseCommand(options, action) {
  const { json } = options;
  if (action !== undefined && action !== "withdraw") fail(EXIT.usage, `unknown "clearinghouse ${action}". Run: livepeer clearinghouse, or livepeer clearinghouse withdraw`, json);
  if (!atTerminal(json)) fail(EXIT.usage, "this asks about your wallet, so it needs a person at a terminal. To do it with files instead, see deploy/README.md, \"Running the network profile\"", json);
  const dir = path.resolve(options.dir ?? ROOT);
  const envFile = path.join(dir, ".env");
  const configFile = path.join(dir, "instance.config.json");
  if (!existsSync(envFile) || !existsSync(configFile)) fail(EXIT.usage, "there is no instance here yet. Run: livepeer setup", json);
  const env = parseEnv(readFileSync(envFile, "utf8"));

  if (!env.ENGINE_ADMIN_TOKEN) {
    if (action !== undefined) fail(EXIT.usage, "payments aren't set up here, so there is nothing to take back", json);
    await goReal(dir, options, json);
    printOwnerLink(dir, readJson(configFile));
    return;
  }
  needDocker(json);
  try {
    await clearinghouse({ action, folder: networkFolder(), rpcUrl: options["rpc-url"], tools: networkTools(dir) });
  } catch (error) {
    fail(EXIT.problems, error.message, json);
  }
}

async function upgrade(options) {
  const { json } = options;
  const dir = path.resolve(options.dir ?? ROOT);
  const envFile = path.join(dir, ".env");
  if (!existsSync(envFile)) fail(EXIT.usage, "no .env here. Run: livepeer setup", json);
  const pins = release();
  // An instance set up before the bundle had its own Postgres or storage has no secrets for them yet; one already set is kept.
  const merged = mergeEnv(readFileSync(envFile, "utf8"), { ...pins, POSTGRES_PASSWORD: randomBytes(24).toString("base64url"), ...storageSecrets() }, { overwrite: Object.keys(pins) });
  writeFileSync(envFile, merged.text, { mode: 0o600 });
  if (options.network) {
    const { missing } = prepareNetwork(dir, json, (message) => json || process.stdout.write(`${message}\n`));
    if (missing.length > 0) fail(EXIT.config, stillNeeded(missing), json);
  }
  needDocker(json);
  const services = { network: options.network, identity: hasIdentity(parseEnv(merged.text)), capture: json };
  if (options["build-only"]) {
    const built = compose(dir, ["build"], { ...services, network: options.network || parseEnv(merged.text).ENGINE_URL === BUNDLE_ENGINE });
    if (built.status !== 0) fail(EXIT.start, `the images couldn't be built${built.stderr ? `: ${built.stderr.trim().split("\n").pop()}` : ""}`, json);
    if (json) process.stdout.write(`${JSON.stringify({ ok: true, built: pins.APP_VERSION })}\n`);
    return;
  }
  // An update has built it already, and building again could replace a part that is to keep running.
  const up = compose(dir, ["up", "-d", options.built ? "--no-build" : "--build"], services);
  if (up.status !== 0) fail(EXIT.start, startFailure(dir, up), json);
  const migrated = migrations(dir);
  const url = `http://localhost:${parseEnv(merged.text).APP_PORT || 3000}`;
  // Videos may be going on without it, so an update finds out as soon as it can.
  const health = await waitForHealth(`${appHere(parseEnv(merged.text))}/api/health`, 120, () => options.built && appKeepsFalling(dir, services));
  if (!health.ok) fail(EXIT.health, `the app did not become healthy (${health.detail}). Run: livepeer doctor`, json);
  // A realm is made once, so one from an earlier release is given what this one's console needs of it.
  const after = parseEnv(merged.text);
  const names = hasIdentity(after) && (await waitForIdentity(after.IDENTITY_PORT || 8180, 180)) ? await ensureNames(after, (message) => json || process.stdout.write(`${message}\n`)) : null;
  if (json) process.stdout.write(`${JSON.stringify({ ok: true, version: pins.APP_VERSION, engine: pins.ENGINE_REF, changed: merged.changed, migrations: migrated, ...(names ? { names } : {}) })}\n`);
  else process.stdout.write(`upgraded to ${pins.APP_VERSION} (engine ${pins.ENGINE_REF.slice(0, 7)}); migrations applied: ${migrated?.applied ?? "unknown"}; ready at ${url}\n`);
}

/** Calls Docker for the bundle with every part this instance has. */
function bundle(dir) {
  const env = () => parseEnv(readFileSync(path.join(dir, ".env"), "utf8"));
  const within = { cwd: ROOT, env: { INSTANCE_DIR: dir } };
  return {
    env,
    compose: (args) => {
      const now = env();
      const profiles = [now.ENGINE_URL === BUNDLE_ENGINE && "network", hasIdentity(now) && "identity", takesCards(dir) && "cards", now.UPDATES_HELPER === "1" && "updates"].filter(Boolean);
      return run("docker", ["compose", "-f", path.join(ROOT, "deploy/compose.yaml"), "--env-file", path.join(dir, ".env"), ...profiles.flatMap((name) => ["--profile", name]), ...args], within);
    },
    docker: (args) => run("docker", args, within),
    git: (args) => run("git", ["-C", ROOT, ...args], within),
    // A process of its own, so that it is the new version's once that is in place.
    async livepeer(args) {
      const { ok, stdout, stderr } = await run(process.execPath, [fileURLToPath(import.meta.url), ...args, "--json", "--dir", dir], within);
      if (ok) return { ok, stdout, stderr };
      let error = stderr;
      try {
        ({ error } = JSON.parse(stdout.trim().split("\n").at(-1)));
      } catch {
        // It stopped before it could say.
      }
      return { ok, stdout: "", stderr: error };
    },
  };
}

/** What the console is told of an update, and answers. Null when it doesn't. Only something that can read .env may ask. */
async function tellConsole(env, body) {
  try {
    const response = await fetch(`${appHere(env)}/api/updates/helper`, { method: "POST", redirect: "error", headers: { "Content-Type": "application/json", Authorization: `Bearer ${env.UPDATES_TOKEN ?? ""}` }, body: JSON.stringify(body), signal: AbortSignal.timeout(20_000) });
    return response.ok ? await response.json() : null;
  } catch {
    return null;
  }
}

const OUTCOMES = {
  current: () => "This is the newest version already.",
  done: ({ version }) => `Updated to ${version}.`,
  cancelled: () => "The update was cancelled in the console. Nothing changed.",
  went_back: ({ version, why }) => `${version ?? "The new version"} didn't work${why ? ` (${why})` : ""}, so the old version is back.`,
  failed: ({ why }) => `Nothing changed. ${why ?? "The update was cut off before it was installed."}`,
  stuck: ({ why }) => why,
};

async function updateCommand(options) {
  const { json } = options;
  const dir = path.resolve(options.dir ?? ROOT);
  if (!existsSync(path.join(dir, ".env"))) fail(EXIT.usage, "no .env here. Run: livepeer setup", json);
  needDocker(json);
  const { env, ...tools } = bundle(dir);
  const say = (message) => json || process.stdout.write(`${message}\n`);
  const report = async (step, about) => {
    // The console may only just be up again, and it has to hear how it ended.
    for (let tries = ["done", "went_back", "failed"].includes(step) ? 10 : 1; tries > 0; tries--) {
      if (await tellConsole(env(), { step, ...about })) return;
      if (tries > 1) await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  };
  const made = updater({ root: ROOT, dir, ...tools, readEnv: env, report, say, askQuiet: (version, videosCarryOn) => tellConsole(env(), { step: "ready", version, videosCarryOn }), healthy: async (seconds) => (await waitForHealth(`${appHere(env())}/api/health`, seconds)).ok });
  let result;
  try {
    result = await made.update({ to: options.to, now: options.now });
  } catch (error) {
    fail(EXIT.problems, error.message, json);
  }
  if (["failed", "went_back", "stuck"].includes(result.outcome)) fail(EXIT.problems, OUTCOMES[result.outcome](result), json);
  if (json) process.stdout.write(`${JSON.stringify({ ok: true, ...result })}\n`);
  else say(OUTCOMES[result.outcome](result));
}

/** Where Docker answers on this computer, and who may ask it. On a Mac both are inside Docker Desktop's own Linux. */
function dockerSocket() {
  const inspected = spawnSync("docker", ["context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], { encoding: "utf8" }).stdout?.trim() ?? "";
  const socket = process.platform === "linux" && inspected.startsWith("unix://") ? inspected.slice("unix://".length) : "/var/run/docker.sock";
  return { socket, group: process.platform === "linux" && existsSync(socket) ? String(statSync(socket).gid) : "0" };
}

/** What .env needs for the helper, or null where it can't run: it moves a git checkout, so there has to be one. */
function helperSettings(dir) {
  // It is given the checkout's folder and no other, so everything it reads has to be in there.
  const outside = [dir, networkFolder()].some((folder) => path.relative(ROOT, folder).startsWith(".."));
  if (process.platform === "win32" || outside || !existsSync(path.join(ROOT, ".git"))) return null;
  const { socket, group } = dockerSocket();
  const { uid, gid } = statSync(ROOT);
  return { UPDATES_HELPER: "1", UPDATES_TOKEN: randomBytes(32).toString("base64url"), UPDATES_ROOT: ROOT, UPDATES_DIR: dir, UPDATES_USER: `${uid}:${gid}`, UPDATES_DOCKER_SOCKET: socket, UPDATES_DOCKER_GROUP: group };
}
const HELPER_FOLLOWS = ["UPDATES_HELPER", "UPDATES_ROOT", "UPDATES_DIR", "UPDATES_USER", "UPDATES_DOCKER_SOCKET", "UPDATES_DOCKER_GROUP"];

async function updatesCommand(options, action) {
  const { json } = options;
  const dir = path.resolve(options.dir ?? ROOT);
  const envFile = path.join(dir, ".env");
  if (!["on", "off", "listen"].includes(action)) fail(EXIT.usage, "say which: livepeer updates on, or livepeer updates off", json);
  if (!existsSync(envFile)) fail(EXIT.usage, "no .env here. Run: livepeer setup", json);
  needDocker(json);
  const { env, compose: call } = bundle(dir);
  if (action === "listen") {
    const say = (message) => process.stdout.write(`${new Date().toISOString()} ${message}\n`);
    // A container of its own does the work, since this one is replaced by it.
    const start = (version) => call(["run", "--rm", "-d", "--no-deps", "updater", "update", "--dir", dir, ...(version ? ["--to", version] : [])]);
    return listen({ ask: () => tellConsole(env(), { step: "waiting" }), start, failed: (version, why) => tellConsole(env(), { step: "failed", version, why }), unfinished: () => cutOff(dir), say });
  }
  const save = (values) => writeFileSync(envFile, mergeEnv(readFileSync(envFile, "utf8"), values, { overwrite: HELPER_FOLLOWS }).text, { mode: 0o600 });
  if (action === "off") {
    await call(["rm", "--stop", "--force", "updater"]);
    save({ UPDATES_HELPER: "0" });
  } else {
    const settings = helperSettings(dir);
    if (!settings) fail(EXIT.usage, "updating from the console needs a git checkout of Livepeer on Linux or a Mac, with the instance's files inside it", json);
    save(settings);
    // The app is started again to be given the word the helper knows it by.
    const up = await call(["up", "-d", "--build", "--no-deps", "updater", "app"]);
    if (!up.ok) fail(EXIT.start, `the helper didn't start: ${up.stderr.trim().split("\n").at(-1)}`, json);
  }
  if (json) process.stdout.write(`${JSON.stringify({ ok: true, updates: action })}\n`);
  else process.stdout.write(action === "on" ? "On. An owner can now update from the console, under System.\n" : "Off. To update, run: ./livepeer update\n");
}

/** The instance as its commands to back up, move and restore see it: every part of the bundle, whichever it runs. */
function wholeBundle(dir) {
  const every = { network: true, identity: true };
  return {
    composeArgs: (args) => composeArgs(dir, args, every),
    compose: (args, { input, stdin } = {}) => spawnSync("docker", composeArgs(dir, args, every), { cwd: dir, encoding: "utf8", maxBuffer: 2 ** 26, stdio: [stdin ?? (input === undefined ? "ignore" : "pipe"), "pipe", "pipe"], input, env: { ...process.env, INSTANCE_DIR: dir } }),
  };
}

/** The least a file's password may have. The file holds the wallet, and whoever has a copy can guess for as long as they like. */
const PASSWORD_LENGTH = 12;

/** The password of a backup: from stdin for a script, else asked for, twice when it is a new one. Never on the command line, where other programs can read it. */
async function filePassword(options, { again }) {
  const { json } = options;
  if (options["password-stdin"]) {
    const password = readFileSync(0, "utf8").replace(/\r?\n$/, "");
    if (again && password.length < PASSWORD_LENGTH) fail(EXIT.usage, `the password needs ${PASSWORD_LENGTH} characters or more`, json);
    return password;
  }
  if (!atTerminal(json)) fail(EXIT.usage, "this asks for a password, so it needs a person at a terminal, or --password-stdin", json);
  const lines = terminal();
  try {
    if (!again) return await lines.secret("The file's password: ");
    process.stdout.write(`Choose a password for the file, of ${PASSWORD_LENGTH} characters or more. Nobody can open the file without it, and it can't be recovered, so save it now.\n`);
    for (;;) {
      const password = await lines.secret("Password: ");
      if (password.length < PASSWORD_LENGTH) process.stdout.write(`That has fewer than ${PASSWORD_LENGTH} characters.\n`);
      else if ((await lines.secret("The same again: ")) === password) return password;
      else process.stdout.write("Those two weren't the same.\n");
    }
  } finally {
    lines.close();
  }
}

/** Asks for a yes. Without a terminal it takes --yes. */
async function agree(options, about, question) {
  if (options.yes) return;
  if (!atTerminal(options.json) || options["password-stdin"]) fail(EXIT.usage, `${about} Pass --yes to say so`, options.json);
  const yes = await ask(about, `${question} (y/N)`, (answer) => (["", "n", "no"].includes(answer) ? false : ["y", "yes"].includes(answer) ? true : undefined));
  if (!yes) {
    process.stdout.write("Nothing was changed.\n");
    process.exit(EXIT.ok);
  }
}

const sizeOf = (bytes) => (bytes < 1e6 ? `${Math.ceil(bytes / 1e3)} KB` : bytes < 1e9 ? `${Math.round(bytes / 1e6)} MB` : `${(bytes / 1e9).toFixed(1)} GB`);

/** Writes everything the instance keeps to one locked file. `kind` is "move" when this copy is to stay off afterwards. */
async function packInstance(options, kind) {
  const { json } = options;
  const dir = path.resolve(options.dir ?? ROOT);
  if (![".env", "instance.config.json"].every((name) => existsSync(path.join(dir, name)))) fail(EXIT.usage, "there is no instance here yet. Run: livepeer setup", json);
  const file = path.resolve(options.out ?? path.join(dir, `livepeer-${new Date().toISOString().slice(0, 16).replace(/[-:]/g, "").replace("T", "-")}.livepeer`));
  if (existsSync(file)) fail(EXIT.usage, `${file} is already there. Choose another name with --out`, json);
  needDocker(json);
  if (kind === "move") await agree(options, "This copy stops now and stays off, and nobody can use it until the file is opened on the new machine. A video being made is lost, so finish those first.", "Pack it up and turn it off?");
  const password = await filePassword(options, { again: true });
  const say = (message) => json || process.stdout.write(`${message}\n`);
  const { APP_COMMIT, ENGINE_REF } = release();
  let packed;
  try {
    packed = await pack({ kind, dir, networkDir: networkFolder(), file, password, ...wholeBundle(dir), version: { commit: APP_COMMIT, engine: ENGINE_REF }, say });
  } catch (error) {
    fail(EXIT.problems, error.message, json);
  }
  const env = parseEnv(readFileSync(path.join(dir, ".env"), "utf8"));
  // These are where the instance can still reach them from anywhere, so they aren't in the file.
  const elsewhere = [env.DATABASE_URL && "database", env.S3_ENDPOINT && "file storage"].filter(Boolean);
  if (json) return void process.stdout.write(`${JSON.stringify({ ok: true, file, bytes: packed.bytes, wallet: packed.manifest.wallet, moved: kind === "move", not_included: elsewhere })}\n`);
  say(`\nEverything is in one locked file (${sizeOf(packed.bytes)}):\n  ${file}`);
  if (packed.manifest.wallet) say("Your wallet is in it. Whoever has the file and its password can take what the wallet holds.");
  if (elsewhere.length > 0) say(`Your own ${elsewhere.join(" and ")} isn't in it, and stays where it is.`);
  if (kind === "move") say("\nThis copy is off. On the new machine, follow docs/getting-started.md, \"Move it to a server\".\nThe old data is still here until you delete it.");
}

const backup = (options) => packInstance(options, "backup");

async function move(options) {
  if (!options.undo) return packInstance(options, "move");
  const marker = path.join(path.resolve(options.dir ?? ROOT), MOVED);
  if (!existsSync(marker)) fail(EXIT.usage, "this copy wasn't moved, so there is nothing to undo", options.json);
  await agree(options, "Two copies must never run at once: they would pay from the same wallet and lose track of what is spent.", "Is the new copy off for good?");
  rmSync(marker);
  if (options.json) process.stdout.write(`${JSON.stringify({ ok: true })}\n`);
  else process.stdout.write("This copy can start again. Run: ./livepeer setup\n");
}

/** Opens a file that `backup` or `move` made, on a machine with nothing set up, and starts the instance. */
async function restore(options, source) {
  const { json } = options;
  const dir = path.resolve(options.dir ?? ROOT);
  const networkDir = networkFolder();
  if (!source || !existsSync(source)) fail(EXIT.usage, source ? `${source} isn't there` : "say which file: livepeer restore <file>", json);
  if (options.domain !== undefined && !DOMAIN.test(options.domain)) fail(EXIT.usage, `--domain is a name such as video.example.com, with no https:// (got "${options.domain}")`, json);
  const here = alreadyHere({ dir, networkDir });
  if (here) fail(EXIT.usage, `an instance is already set up here (${here}), and restoring never writes over one. Use a fresh copy of the code on a machine that has none`, json);
  needDocker(json);
  const file = path.resolve(source);
  const password = await filePassword(options, { again: false });
  const say = (message) => json || process.stdout.write(`${message}\n`);
  mkdirSync(dir, { recursive: true });

  say("Checking the file...");
  let unlocked;
  try {
    unlocked = await unlock({ file, password, dir });
  } catch (error) {
    fail(EXIT.problems, error.message, json);
  }
  // What was unlocked is on disk in the clear until it is in its place, so it goes however this ends.
  process.on("exit", unlocked.discard);
  let restored;
  // Ctrl-C reaches what is running too, which then fails, and what was written is taken away again.
  const interrupted = () => {};
  process.on("SIGINT", interrupted);
  try {
    const { manifest } = unlocked;
    const { APP_COMMIT, ENGINE_REF } = release();
    // Its databases may have what an older version doesn't know.
    if (manifest.commit && APP_COMMIT && spawnSync("git", ["merge-base", "--is-ancestor", manifest.commit, "HEAD"], { cwd: ROOT, stdio: "ignore" }).status !== 0) {
      throw new Error(`the file was made by a version this copy of the code doesn't have (${manifest.commit.slice(0, 7)}). Run git pull, or check that version out, then this again`);
    }
    if (manifest.kind !== "move" && manifest.wallet) {
      await agree(options, "This is a backup, so the instance it came from may still be running. Two copies must never run at once: they would pay from the same wallet and lose track of what is spent.", "Is the other copy off for good?");
    }
    if (manifest.engine !== ENGINE_REF) say("The engine here is another version than the one the file came from. If it doesn't start, see AGENTS.md, \"Upgrade\".");
    restored = await unpack({ unlocked, file, password, dir, networkDir, domain: options.domain, compose: wholeBundle(dir).compose, parseEnv, setEnv: (text, values) => mergeEnv(text, values, { overwrite: Object.keys(values) }).text, say });
  } catch (error) {
    fail(EXIT.problems, `${error.message}. Nothing was left behind`, json);
  }
  process.off("SIGINT", interrupted);
  unlocked.discard();

  const { env, config } = restored;
  say("Starting it. The first time, this builds everything and takes a few minutes...");
  await setup({ ...options, domain: undefined, network: env.ENGINE_URL === BUNDLE_ENGINE });
  if (json) return;
  say(`\nIt's back, with everyone's accounts, keys and videos, at ${publicAddress(config, env.APP_PORT)}`);
  if (!options.domain) return;
  if (config.auth?.provider === "oidc" && !hasIdentity(env)) say(`Your sign-in provider has to allow the new address: https://${options.domain}/auth/callback`);
  if (config.auth?.provider !== "oidc") say("It runs on sample data with the test sign-in, which doesn't answer on a public address. docs/agent-runbook.md, A5, connects a real one.");
  if (env.DATABASE_URL) say("If the console's Settings page has the old domain, change it there too.");
  say("Passkeys belong to one address, so people sign in with their password and add a new one. Apps and agents need the new address. Their keys still work.");
}

/** Commands that would start a copy that was moved. */
const STARTS = ["setup", "upgrade", "update", "updates", "clearinghouse", "cards", "connect-engine", "backup", "move", "restore"];

let parsed;
try {
  parsed = parseArgs({
    allowPositionals: true,
    options: {
      preset: { type: "string" },
      mode: { type: "string" },
      config: { type: "string" },
      "sign-up": { type: "string" },
      dir: { type: "string" },
      port: { type: "string" },
      url: { type: "string" },
      domain: { type: "string" },
      "rpc-url": { type: "string" },
      "grant-usd": { type: "string" },
      name: { type: "string" },
      "engine-url": { type: "string" },
      "identity-url": { type: "string" },
      "admin-user": { type: "string" },
      "admin-token-stdin": { type: "boolean", default: false },
      "host-top-up": { type: "boolean", default: false },
      "mock-only": { type: "boolean", default: false },
      network: { type: "boolean", default: false },
      identity: { type: "boolean", default: false },
      out: { type: "string" },
      "password-stdin": { type: "boolean", default: false },
      undo: { type: "boolean", default: false },
      yes: { type: "boolean", default: false },
      "no-start": { type: "boolean", default: false },
      to: { type: "string" },
      now: { type: "boolean", default: false },
      "build-only": { type: "boolean", default: false },
      built: { type: "boolean", default: false },
      json: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
  });
} catch (error) {
  fail(EXIT.usage, error.message, process.argv.includes("--json"));
}

const [command, action] = parsed.positionals;
const commands = { setup, doctor, upgrade, update: updateCommand, updates: updatesCommand, clearinghouse: clearinghouseCommand, cards: cardsCommand, "invite-operator": inviteOperator, "connect-engine": connectEngine, "grant-names": grantNamesCommand, backup, move, restore };
if (parsed.values.help || !command) {
  process.stdout.write(`${USAGE}\n`);
  process.exit(command || parsed.values.help ? EXIT.ok : EXIT.usage);
}
if (!(command in commands)) fail(EXIT.usage, `unknown command "${command}". Run: livepeer --help`, parsed.values.json);
if (STARTS.includes(command) && !(command === "move" && parsed.values.undo) && existsSync(path.join(path.resolve(parsed.values.dir ?? ROOT), MOVED))) {
  fail(EXIT.usage, "this instance was moved to another machine, so this copy stays off. If the new one is off for good and you want this one back, run: livepeer move --undo", parsed.values.json);
}
await commands[command](parsed.values, action);
