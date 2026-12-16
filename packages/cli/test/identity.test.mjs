import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const bin = fileURLToPath(new URL("../bin/livepeer.mjs", import.meta.url));
const run = (dir, ...args) => spawnSync(process.execPath, [bin, "setup", "--no-start", "--json", "--dir", dir, ...args], { encoding: "utf8" });
const env = (dir) => Object.fromEntries(readFileSync(path.join(dir, ".env"), "utf8").split("\n").filter((line) => /^[A-Z0-9_]+=/.test(line)).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
const config = (dir) => JSON.parse(readFileSync(path.join(dir, "instance.config.json"), "utf8"));

test("setup --identity points a new instance at the bundle's own sign-in, and keeps it on", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "livepeer-identity-"));
  const first = run(dir, "--identity", "--port", "3200");
  assert.equal(first.status, 0, first.stderr);
  assert.deepEqual(JSON.parse(first.stdout).identity, { url: "http://identity.localhost:8180/identity", issuer: "http://identity.localhost:8180/identity/realms/livepeer", admin_console: "http://identity.localhost:8180/identity/admin" });
  assert.deepEqual(config(dir).auth.oidc, { issuer: "http://identity.localhost:8180/identity/realms/livepeer", clientId: "livepeer", methodParam: "kc_idp_hint", signInPage: "provider" });
  assert.deepEqual(config(dir).auth.methods, ["email", "passkey"]);
  const made = env(dir);
  assert.equal(made.IDENTITY_APP_URL, "http://localhost:3200");
  assert.ok(made.IDENTITY_ADMIN_PASSWORD.length >= 32 && made.OIDC_CLIENT_SECRET.length >= 32);
  // No secret is in what setup prints.
  assert.ok(!first.stdout.includes(made.IDENTITY_ADMIN_PASSWORD) && !first.stdout.includes(made.OIDC_CLIENT_SECRET));

  // A later setup without the flag keeps the service and every value it was made with.
  const again = run(dir);
  assert.equal(again.status, 0, again.stderr);
  assert.equal(JSON.parse(again.stdout).identity.url, made.IDENTITY_URL);
  assert.deepEqual(env(dir), made);
});

test("setup --identity uses the instance's domain, and leaves a config that names another provider alone", () => {
  const onDomain = mkdtempSync(path.join(tmpdir(), "livepeer-identity-"));
  const preset = JSON.parse(readFileSync(new URL("../../config/presets/full.json", import.meta.url), "utf8"));
  delete preset.$schema;
  writeFileSync(path.join(onDomain, "instance.config.json"), JSON.stringify({ ...preset, domain: "video.example.test" }));
  assert.equal(run(onDomain, "--identity").status, 0);
  assert.equal(config(onDomain).auth.oidc.issuer, "https://video.example.test/identity/realms/livepeer");
  assert.equal(env(onDomain).IDENTITY_APP_URL, "https://video.example.test");

  const elsewhere = mkdtempSync(path.join(tmpdir(), "livepeer-identity-"));
  const theirs = { provider: "oidc", oidc: { issuer: "https://id.example.test", clientId: "web_1" } };
  writeFileSync(path.join(elsewhere, "instance.config.json"), JSON.stringify({ ...preset, auth: theirs }));
  assert.equal(run(elsewhere, "--identity").status, 0);
  assert.deepEqual(config(elsewhere).auth, theirs);
});

test("setup without --identity starts no sign-in of its own", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "livepeer-identity-"));
  const plain = run(dir);
  assert.equal(plain.status, 0, plain.stderr);
  assert.equal(JSON.parse(plain.stdout).identity, undefined);
  assert.equal(env(dir).IDENTITY_URL, "");
  assert.equal(config(dir).auth.provider, "mock");
});

test("setup gives the sign-in pages the instance's mark and colours, and follows the config when it changes", () => {
  const dir = mkdtempSync(path.join(tmpdir(), "livepeer-identity-"));
  assert.equal(run(dir, "--identity", "--port", "3200").status, 0);
  const first = env(dir);
  assert.equal(first.IDENTITY_SYMBOL_URL, "http://localhost:3200/brand/livepeer-symbol.svg");
  assert.equal(first.IDENTITY_SYMBOL_TINT, "true");
  assert.equal(first.IDENTITY_THEME, "");
  assert.equal(first.IDENTITY_BROWSE_URL, "http://localhost:3200/");

  // A config from before there were modes: no app, and open to anyone.
  const changed = { ...config(dir), auth: { ...config(dir).auth, signUp: "open" }, payments: { provider: "mock" }, surfaces: { ...config(dir).surfaces, app: false }, logo: { symbol: "https://cdn.example.test/mark.png", tint: false }, theme: { dark: { primary: "#40bf86" } } };
  writeFileSync(path.join(dir, "instance.config.json"), JSON.stringify(changed));
  assert.equal(run(dir).status, 0);
  const second = env(dir);
  assert.equal(second.IDENTITY_SYMBOL_URL, "https://cdn.example.test/mark.png");
  assert.equal(second.IDENTITY_SYMBOL_TINT, "false");
  assert.deepEqual(JSON.parse(second.IDENTITY_THEME), { dark: { primary: "#40bf86" } });
  // No app to look around. Anyone may sign up here, so the developer pages are the way out.
  assert.equal(second.IDENTITY_BROWSE_URL, "http://localhost:3200/developers");
  // Once only the team may sign in, a guest can read nothing, and there is no way out.
  assert.equal(run(dir, "--sign-up", "closed").status, 0);
  assert.equal(env(dir).IDENTITY_BROWSE_URL, "");
  // What the realm was made with is still kept.
  assert.equal(second.OIDC_CLIENT_SECRET, first.OIDC_CLIENT_SECRET);
});
