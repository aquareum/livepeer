import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { credentialsFile, networkFiles, networkUser } from "../lib/network-files.mjs";

const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const fresh = () => mkdtempSync(path.join(tmpdir(), "livepeer-network-"));
const read = (dir, name) => readFileSync(path.join(dir, name), "utf8");
const ALL = ["secrets/clearinghouse.toml", "secrets/webhook-url", "secrets/webhook-headers", "secrets/kafka-username", "secrets/kafka-password", "secrets/set-aside", "network.env"];
const secretOf = (toml, id) => new RegExp(`id = "${id}"\\nsecret = "([0-9a-f]{64})"`).exec(toml)?.[1];

test("the credentials are the ones the one-container image makes", () => {
  const script = readFileSync(new URL("../../../deploy/images/paid/entrypoint.sh", import.meta.url), "utf8");
  const [, written] = /clearinghouse\.toml" <<EOF\n([\s\S]*?)EOF\n/.exec(script);
  const variables = { operator: "BATTERIES_OPERATOR_TOKEN", "builder-engine": "BATTERIES_ENGINE_TOKEN", "grant-desk": "BATTERIES_GRANT_DESK_TOKEN", signer: "SIGNER_WEBHOOK_TOKEN", accounting: "KAFKA_ACCOUNTING_SECRET", producer: "KAFKA_PRODUCER_SECRET" };
  assert.equal(credentialsFile(Object.fromEntries(Object.entries(variables).map(([id, name]) => [id, `$${name}`]))), written);
});

test("each service is given the secret the payment provider knows it by, readable by its owner only", () => {
  const dir = fresh();
  assert.deepEqual(networkFiles(dir).made, ALL);
  const toml = read(dir, "secrets/clearinghouse.toml");
  assert.equal(read(dir, "secrets/webhook-headers"), `Livepeer-Clearinghouse-Token:${secretOf(toml, "signer")}`);
  assert.equal(read(dir, "secrets/kafka-password"), secretOf(toml, "producer"));
  const env = read(dir, "network.env");
  assert.ok(env.includes(`LPB_BATTERIES_TOKEN=${secretOf(toml, "builder-engine")}\n`));
  assert.ok(env.includes(`LPB_BATTERIES_GRANTS_TOKEN=${secretOf(toml, "grant-desk")}\n`));
  assert.equal(Buffer.from(/^LPB_SECRET_KEY=([\w-]{43}=)$/m.exec(env)[1], "base64url").length, 32);
  for (const name of ALL) assert.equal(statSync(path.join(dir, name)).mode & 0o777, 0o600, name);
});

test("what is there is kept, and what is missing is made to match it", () => {
  const dir = fresh();
  networkFiles(dir);
  const before = ALL.map((name) => read(dir, name));
  assert.deepEqual(networkFiles(dir).made, []);
  rmSync(path.join(dir, "secrets/webhook-headers"));
  writeFileSync(path.join(dir, "network.env"), before.at(-1).replace(/^LPB_BATTERIES_TOKEN=.*$/m, "LPB_BATTERIES_TOKEN=").replace("LPB_LOG_JSON=true", "LPB_LOG_JSON=false"));
  assert.deepEqual(networkFiles(dir).made, ["secrets/webhook-headers", "network.env"]);
  assert.deepEqual(ALL.slice(0, -1).map((name) => read(dir, name)), before.slice(0, -1));
  const lines = (text) => text.trim().split("\n").sort();
  assert.deepEqual(lines(read(dir, "network.env")), lines(before.at(-1).replace("LPB_LOG_JSON=true", "LPB_LOG_JSON=false")));
});

test("ETH in a wallet that was already there isn't set aside until its owner says so", () => {
  const dir = fresh();
  networkFiles(dir);
  assert.equal(read(dir, "secrets/set-aside"), "on");
  rmSync(path.join(dir, "secrets/set-aside"));
  writeFileSync(path.join(dir, "secrets/keystore.json"), "{}");
  assert.deepEqual(networkFiles(dir).made, ["secrets/set-aside"]);
  assert.equal(read(dir, "secrets/set-aside"), "off");
});

test("credentials whose other half is gone are refused, and nothing is written", () => {
  const dir = fresh();
  networkFiles(dir);
  rmSync(path.join(dir, "secrets/clearinghouse.toml"));
  assert.throws(() => networkFiles(dir), /belong to a clearinghouse\.toml that isn't there/);
  assert.ok(!existsSync(path.join(dir, "secrets/clearinghouse.toml")));
});

test("the services run as the account that owns the files, and never as root", () => {
  const dir = fresh();
  networkFiles(dir);
  const { uid, gid } = statSync(path.join(dir, "secrets"));
  if (uid === 0) {
    assert.equal(networkUser(dir), "10001:10001");
    for (const name of ALL.slice(0, -1)) assert.equal(statSync(path.join(dir, name)).uid, 10001, name);
    assert.equal(networkUser(dir), "10001:10001");
    assert.throws(() => networkUser(dir, { uid: 1000, gid: 1000 }), /must belong to you/);
  } else {
    assert.equal(networkUser(dir), `${uid}:${gid}`);
    assert.throws(() => networkUser(dir, { uid: uid + 1, gid }), /must belong to you/);
  }
});

test("setup --network makes them, prints none of them, and stops before starting while the wallet is missing", () => {
  const dir = fresh();
  // A Docker that answers, so this doesn't depend on the machine having one: setup asks for it first.
  const tools = fresh();
  writeFileSync(path.join(tools, "docker"), "#!/bin/sh\nexit 0\n", { mode: 0o755 });
  const PATH = `${tools}${path.delimiter}${process.env.PATH}`;
  const setup = (...args) => spawnSync(process.execPath, [bin, "setup", "--network", "--json", "--dir", dir, ...args], { encoding: "utf8", env: { ...process.env, PATH, NETWORK_DIR: dir } });
  const written = setup("--no-start");
  assert.equal(written.status, 0, written.stderr);
  assert.deepEqual(JSON.parse(written.stdout).network, { made: ALL, missing: ["keystore.json", "keystore-password", "rpc-url"].map((name) => path.join(dir, "secrets", name)) });
  assert.match(read(dir, ".env"), /^NETWORK_USER=[1-9]\d*:\d+$/m);
  assert.doesNotMatch(written.stdout, new RegExp(secretOf(read(dir, "secrets/clearinghouse.toml"), "operator")));
  writeFileSync(path.join(dir, "secrets/keystore.json"), "{}");
  const stopped = setup();
  assert.equal(stopped.status, 3);
  assert.match(stopped.stdout + stopped.stderr, /keystore-password.*rpc-url/s);
  assert.doesNotMatch(stopped.stdout + stopped.stderr, /keystore\.json/);
});

test("connect-engine has people's jobs paid through the engine, whether or not it sells", async () => {
  const engine = createServer((request, response) => {
    const answer = { "/readyz": {}, "/v1/clearinghouse/tenants": { tenant_id: "t1", admin_key: { token: "tenant-admin" } }, "/v1/clearinghouse/keys": { token: "reader" } }[request.url];
    response.writeHead(answer ? 200 : 404, { "content-type": "application/json" }).end(JSON.stringify(answer ?? {}));
  });
  await new Promise((resolve) => engine.listen(0, "127.0.0.1", resolve));
  const connect = async (mode) => {
    const dir = fresh();
    spawnSync(process.execPath, [bin, "setup", "--no-start", "--json", "--mode", mode, "--dir", dir]);
    const child = spawn(process.execPath, [bin, "connect-engine", "--grant-usd", "5", "--engine-url", `http://127.0.0.1:${engine.address().port}`, "--admin-token-stdin", "--json", "--dir", dir]);
    child.stdin.end("clearinghouse-admin");
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    await new Promise((resolve) => child.on("close", resolve));
    return { said: JSON.parse(out).config, provider: JSON.parse(read(dir, "instance.config.json")).payments.provider };
  };
  try {
    assert.deepEqual(await connect("owner"), { said: "updated (payments)", provider: "batteries" });
    assert.deepEqual(await connect("merchant"), { said: "updated (payments)", provider: "batteries" });
  } finally {
    engine.close();
  }
});
