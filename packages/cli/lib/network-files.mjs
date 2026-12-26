// The credentials the bundle's payment provider, signer and engine share (deploy/README.md, "Running the network
// profile"). `setup --network` makes them, and never changes one that is already there: the services hold their
// state under them.
import { randomBytes } from "node:crypto";
import { chownSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";

import { SETTING_ASIDE } from "./clearinghouse.mjs";

/** What only the person who owns the wallet can give, and what each file holds. */
const FROM_THE_PERSON = {
  "keystore.json": "the Ethereum keystore that pays for compute",
  "keystore-password": "the keystore's password, with no line break after it",
  "rpc-url": "an Arbitrum One RPC address",
};

const CREDENTIALS = ["operator", "builder-engine", "grant-desk", "signer", "accounting", "producer"];

/** Clearinghouse Batteries' credentials file. The one `deploy/images/paid/entrypoint.sh` writes is the same. */
export const credentialsFile = (secrets) => `[[credentials]]
id = "operator"
secret = "${secrets.operator}"
[credentials.management]
allow = ["grants.*", "allocations.*", "api_keys.*", "sessions.*",
         "settlements.read", "usage.read", "ledger.read", "escrow.read"]

[[credentials]]
id = "builder-engine"
secret = "${secrets["builder-engine"]}"
[credentials.management]
allow = ["grants.fund", "allocations.create", "allocations.fund", "allocations.read",
         "allocations.status", "allocations.revoke", "api_keys.create", "api_keys.read",
         "api_keys.revoke", "usage.read"]

[[credentials]]
id = "grant-desk"
secret = "${secrets["grant-desk"]}"
[credentials.management]
allow = ["grants.read", "grants.create", "grants.fund", "grants.status", "allocations.read",
         "escrow.read"]

[[credentials]]
id = "signer"
secret = "${secrets.signer}"
[credentials.webhook]
authorize = true

[[credentials]]
id = "accounting"
secret = "${secrets.accounting}"
[credentials.kafka]
username = "accounting"
allow = ["read"]
accounting = true

[[credentials]]
id = "producer"
secret = "${secrets.producer}"
[credentials.kafka]
username = "producer"
allow = ["write"]
`;

/** Each credential's secret, by its id, from a credentials file that is already there. */
function secretsIn(text) {
  const found = {};
  for (const block of text.split("[[credentials]]").slice(1)) {
    const id = /^\s*id\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    const secret = /^\s*secret\s*=\s*"([^"]+)"/m.exec(block)?.[1];
    if (id && secret) found[id] = secret;
  }
  return found;
}

/**
 * Makes what is missing in `<dir>/secrets` and `<dir>/network.env`. Answers with the files it wrote and the ones
 * only the person can add. Throws, with nothing written, when what is there doesn't say what the rest should be.
 */
export function networkFiles(dir) {
  const folder = path.join(dir, "secrets");
  const file = (name) => path.join(folder, name);
  const envFile = path.join(dir, "network.env");
  const env = existsSync(envFile) ? readFileSync(envFile, "utf8") : null;
  const setting = (name) => new RegExp(`^${name}=(.+)$`, "m").exec(env ?? "")?.[1];

  let secrets;
  if (existsSync(file("clearinghouse.toml"))) {
    secrets = secretsIn(readFileSync(file("clearinghouse.toml"), "utf8"));
  } else {
    const orphans = [...["webhook-headers", "kafka-password"].filter((name) => existsSync(file(name))).map((name) => `secrets/${name}`), ...(setting("LPB_BATTERIES_TOKEN") || setting("LPB_BATTERIES_GRANTS_TOKEN") ? ["network.env"] : [])];
    if (orphans.length > 0) throw new Error(`${orphans.join(" and ")} in ${dir} belong to a clearinghouse.toml that isn't there. Put it back in ${folder}, or remove them to have a new set made`);
    secrets = Object.fromEntries(CREDENTIALS.map((id) => [id, randomBytes(32).toString("hex")]));
  }

  const wanted = {
    "clearinghouse.toml": () => credentialsFile(secrets),
    "webhook-url": () => "http://127.0.0.1:8080/v1/signer/authorize",
    "webhook-headers": () => `Livepeer-Clearinghouse-Token:${need("signer")}`,
    "kafka-username": () => "producer",
    "kafka-password": () => need("producer"),
    // Whether what arrives in the wallet is set aside for jobs. `livepeer clearinghouse withdraw` turns it off. A wallet that
    // was here before this could has ETH its owner may have taken back, so only they turn it on, with `livepeer clearinghouse`.
    "set-aside": () => (existsSync(file("keystore.json")) ? "off" : SETTING_ASIDE),
  };
  const need = (id) => {
    if (!secrets[id]) throw new Error(`${file("clearinghouse.toml")} has no credential "${id}". Add it, or remove the file to have a new set made`);
    return secrets[id];
  };
  // Every value first, so that one that can't be made leaves nothing half written.
  const writes = Object.entries(wanted).filter(([name]) => !existsSync(file(name))).map(([name, value]) => [name, value()]);

  const missing = [
    ["LPB_BATTERIES_TOKEN", () => need("builder-engine")],
    ["LPB_BATTERIES_GRANTS_TOKEN", () => need("grant-desk")],
    // The engine seals what it stores with this. It takes 32 bytes as base64url, padding included.
    ["LPB_SECRET_KEY", () => `${randomBytes(32).toString("base64url")}=`],
  ].filter(([name]) => !setting(name)).map(([name, value]) => `${name}=${value()}`);
  const kept = (env ?? "LPB_ENGINE_ID=livepeer\nLPB_DEFAULT_CURRENCY=USD\nLPB_LOG_JSON=true\n").split("\n").filter((line) => line !== "" && !missing.some((made) => line === `${made.slice(0, made.indexOf("="))}=`));

  mkdirSync(folder, { recursive: true, mode: 0o700 });
  // Both programs use a file as it is stored, so none ends in a line break.
  for (const [name, value] of writes) writeFileSync(file(name), value, { mode: 0o600 });
  if (missing.length > 0) writeFileSync(envFile, `${[...kept, ...missing].join("\n")}\n`, { mode: 0o600 });

  return {
    made: [...writes.map(([name]) => `secrets/${name}`), ...(missing.length > 0 ? ["network.env"] : [])],
    missing: Object.entries(FROM_THE_PERSON).filter(([name]) => !existsSync(file(name))).map(([name, holds]) => ({ file: file(name), holds })),
  };
}

/** Who the payment provider and the signer run as when the files can't belong to an ordinary account. */
const SERVICE_ID = 10001;

/**
 * The account the payment provider and the signer run as, as `uid:gid`: the one that owns `<dir>/secrets`, so they can
 * read files nobody else can and are never root. Run as root, this gives the files to an account of their own first.
 * Throws when a file belongs to someone else, since the services could not read it.
 */
export function networkUser(dir, { uid = process.getuid?.(), gid = process.getgid?.() } = {}) {
  // Windows, where Docker Desktop lets any container user read a mounted file.
  if (uid === undefined) return `${SERVICE_ID}:${SERVICE_ID}`;
  const folder = path.join(dir, "secrets");
  const files = readdirSync(folder).map((name) => path.join(folder, name));
  if (uid === 0) {
    const owner = statSync(folder);
    const [user, group] = owner.uid === 0 ? [SERVICE_ID, SERVICE_ID] : [owner.uid, owner.gid];
    for (const file of [folder, ...files]) chownSync(file, user, group);
    return `${user}:${group}`;
  }
  const others = files.filter((file) => statSync(file).uid !== uid);
  if (others.length > 0) throw new Error(`${others.join(" and ")} must belong to you, or the network's services can't read ${others.length === 1 ? "it" : "them"}. Run: sudo chown ${uid}:${gid} ${others.join(" ")}`);
  return `${uid}:${gid}`;
}
