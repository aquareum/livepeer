import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

import { BACKUPS_KEPT, backup, finished, held, images, open, progress, removals, replaced, seal, unprotected, UPDATES_KEPT } from "./live-update.mjs";
import { DISCOVERY_FILES, HELPER_FILES, WALLET_FILES, parts } from "../../deploy/images/tags.mjs";

const reviewed = {
  can_admins_bypass: false,
  protection_rules: [{ type: "required_reviewers", reviewers: [{ type: "User" }] }],
  deployment_branch_policy: { protected_branches: false, custom_branch_policies: true },
};
const main = [{ name: "main", type: "branch" }];

test("the key is used only where a person approves, on main, with no way round it", () => {
  assert.deepEqual(unprotected(reviewed, main), []);
  assert.equal(unprotected({ ...reviewed, protection_rules: [] }, main).length, 1);
  assert.equal(unprotected({ ...reviewed, can_admins_bypass: true }, main).length, 1);
  assert.equal(unprotected({ ...reviewed, deployment_branch_policy: null }, []).length, 1);
  assert.equal(unprotected(reviewed, [...main, { name: "claude/*", type: "branch" }]).length, 1);
  assert.equal(unprotected(reviewed, [{ name: "main", type: "tag" }]).length, 1);
  assert.equal(unprotected({}, []).length, 3);
});

test("a plan leaves the job sealed, and opens only whole and with the same key", () => {
  const sealed = seal('{"value":"secret"}', "key");
  assert.equal(sealed.includes("secret"), false);
  assert.equal(open(sealed, "key"), '{"value":"secret"}');
  assert.throws(() => open(sealed, "another"));
  sealed[sealed.length - 1] ^= 1;
  assert.throws(() => open(sealed, "key"));
});

test("a removal is never missed", () => {
  assert.equal(removals({ destructive: false, changeSet: {} }), "nothing");
  assert.equal(removals({ destructive: 0, changeSet: {} }), "nothing");
  assert.equal(removals({ destructive: [], changeSet: {} }), "nothing");
  assert.equal(removals({ destructive: true, changeSet: {} }), "settings");
  assert.equal(removals({ destructive: ["app.STUDIO_APP"], changeSet: {} }), "settings");
  assert.equal(removals({ changeSet: {} }), "settings");
  assert.equal(removals({ destructive: false, changeSet: { changes: [{ kind: "resource.delete" }] } }), "resources");
});

test("only our own images are looked up", () => {
  const changeSet = [{ to: "ghcr.io/o/livepeer-paid:abc" }, { to: "ghcr.io/o/livepeer-paid:abc" }, { to: "postgres:16" }, "ghcr.io/o/none"];
  assert.deepEqual(images({ changeSet }, "ghcr.io/o"), ["ghcr.io/o/livepeer-paid:abc"]);
});

test("a backup counts once it has a size", () => {
  assert.equal(finished(undefined), false);
  assert.equal(finished({ name: "a", usedMB: null, referencedMB: null }), false);
  assert.equal(finished({ name: "a", usedMB: 0, referencedMB: 12 }), true);
});

test("services are ready together, and one that failed is named", () => {
  const service = (serviceName, status) => ({ serviceName, latestDeployment: status && { status } });
  assert.equal(progress([service("app", "SUCCESS"), service("paid", "SLEEPING")]), "ready");
  assert.equal(progress([service("app", "SUCCESS"), service("paid", "DEPLOYING")]), "waiting");
  assert.equal(progress([service("app", "SKIPPED"), service("paid", "SUCCESS"), service("new")]), "ready");
  assert.deepEqual(progress([service("app", "DEPLOYING"), service("paid", "CRASHED")]), ["paid"]);
  // The app's waits for this very run to finish, so the run mustn't wait for it.
  const waiting = [service("app", "WAITING"), service("paid", "SUCCESS")];
  assert.equal(progress(waiting), "ready");
  assert.deepEqual(held(waiting), ["app"]);
  assert.equal(progress([service("app", "WAITING"), service("paid", "DEPLOYING")]), "waiting");
});

/**
 * Runs the plan step with a stand-in for Railway's command that saves `saved` and exits as the real one does, and one
 * for its API, where the volumes named in `full` have no room for another backup, and those in `mine` hold only updates' own.
 */
function runPlan(saved, more = {}, full = [], mine = []) {
  const folder = mkdtempSync(join(tmpdir(), "live-update-"));
  const command = (name, body) => {
    writeFileSync(join(folder, name), `#!/usr/bin/env node\n${body}`);
    chmodSync(join(folder, name), 0o755);
  };
  command(
    "railway",
    `const { writeFileSync } = require("node:fs");
if (process.env._ !== "railway") throw new Error("Railway's SDK would ask the wrong program for its version");
console.log("paid  image changes");
const saved = ${JSON.stringify(saved)};
if (saved) writeFileSync(process.argv[process.argv.indexOf("--out") + 1], JSON.stringify(saved));
process.exit(saved ? 2 : 0);`,
  );
  const api = join(folder, "api.mjs");
  writeFileSync(
    api,
    `const full = ${JSON.stringify(full)};
const mine = ${JSON.stringify(mine)};
globalThis.fetch = async (_url, { body }) => {
  const { query, variables } = JSON.parse(body);
  if (query.startsWith("mutation")) throw new Error("A plan changes nothing");
  if (query.includes("projectToken")) return Response.json({ data: { projectToken: { environmentId: "env" } } });
  if (query.includes("volumeInstances")) {
    const edges = ["engine-data", "paid-state", "db-volume"].map((name) => ({ node: { id: name, volume: { name } } }));
    return Response.json({ data: { environment: { volumeInstances: { edges } } } });
  }
  const name = (i) => (mine.includes(variables.id) ? \`before-update-\${i}-1\` : \`mine-\${i}\`);
  const made = Array.from({ length: full.includes(variables.id) ? ${BACKUPS_KEPT} : ${BACKUPS_KEPT - 1} }, (_, i) => ({
    id: \`b\${i}\`, name: name(i), createdAt: new Date(i * 1000).toISOString(), scheduleId: null,
  }));
  return Response.json({ data: { volumeInstanceBackupList: [...made.reverse(), { name: "daily", scheduleId: "s" }] } });
};`,
  );
  command("docker", `process.exit(process.argv[4].endsWith(":missing") ? 1 : 0);`);
  const env = {
    PATH: `${folder}:${process.env.PATH}`,
    _: process.execPath,
    RAILWAY_TOKEN: "key",
    PLAN: join(folder, "plan.sealed"),
    GITHUB_OUTPUT: join(folder, "output"),
    GITHUB_STEP_SUMMARY: join(folder, "summary"),
    ALLOW_REMOVALS: "false",
    REGISTRY: "ghcr.io",
    ORG: "o",
    ...more,
  };
  const { status, stdout } = spawnSync(process.execPath, ["--import", api, fileURLToPath(new URL("live-update.mjs", import.meta.url)), "plan"], { env, encoding: "utf8" });
  const text = (path) => (existsSync(path) ? readFileSync(path, "utf8") : "");
  return { status, stdout, summary: text(env.GITHUB_STEP_SUMMARY), output: text(env.GITHUB_OUTPUT), sealed: existsSync(env.PLAN) ? readFileSync(env.PLAN) : null };
}

const change = (tag) => ({ destructive: false, changeSet: { image: `ghcr.io/o/livepeer-paid:${tag}`, hidden: "a-secret" } });

test("a plan is shown and passed on whole, and what it hides stays hidden", () => {
  const run = runPlan(change("new"));
  assert.equal(run.status, 0, run.stdout);
  assert.match(run.summary, /paid {2}image changes/);
  assert.equal(run.output, "changes=true\nold_backups=\n");
  assert.deepEqual(JSON.parse(open(run.sealed, "key")), change("new"));
  assert.doesNotMatch(run.stdout + run.summary, /a-secret/);
});

test("every volume with no room for a backup is named before the changes are approved", () => {
  const run = runPlan(change("new"), {}, ["paid-state", "db-volume"]);
  assert.equal(run.status, 0, run.stdout);
  assert.match(run.stdout, /::warning::paid-state and db-volume have no room/);
  assert.match(run.summary, /Before you approve\n\npaid-state and db-volume have no room/);
  assert.doesNotMatch(run.summary, /engine-data/);
  // The plan is still passed on, so making room and approving is enough.
  assert.equal(run.output, "changes=true\nold_backups=\n");
  assert.doesNotMatch(runPlan(change("new")).summary, /no room/);
});

test("the old backups an update would delete are listed before it is approved", () => {
  const run = runPlan(change("new"), {}, ["paid-state", "db-volume"], ["paid-state", "engine-data"]);
  assert.equal(run.status, 0, run.stdout);
  assert.match(run.stdout, /::notice::Approving the next step also deletes these old backups: paid-state\/before-update-0-1\./);
  assert.match(run.summary, /can't be undone\.\n\n- `paid-state\/before-update-0-1`\n\n/);
  assert.match(run.summary, /Before you approve\n\ndb-volume has no room/);
  assert.equal(run.output, "changes=true\nold_backups=paid-state/before-update-0-1\n");
});

test("only the oldest backups made by updates are ever replaced, and the newest are kept", () => {
  const at = (day) => `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`;
  const update = (n, day) => ({ id: `u${n}`, name: `before-update-${n}-1`, createdAt: at(day), scheduleId: null });
  const others = (count) => Array.from({ length: count }, (_, i) => ({ id: `m${i}`, name: `mine-${i}`, createdAt: at(1), scheduleId: null }));
  const scheduled = Array.from({ length: 12 }, (_, i) => ({ id: `s${i}`, name: null, createdAt: at(1), scheduleId: "s" }));
  // By date, not by number or place in the list: 10 comes before 9 as text.
  const four = [update(10, 9), update(9, 8), update(11, 10), update(12, 11)];
  assert.deepEqual(replaced([...others(5), ...four, ...scheduled]), []);
  assert.deepEqual(replaced([...others(6), ...four, ...scheduled]).map((one) => one.id), ["u9"]);
  assert.equal(replaced([...others(BACKUPS_KEPT - UPDATES_KEPT), ...four.slice(0, UPDATES_KEPT)]), null);
  assert.equal(replaced([...others(9), { ...update(1, 1), name: "before-update-keep" }]), null);
  // One with no date can't be placed, so it is left alone.
  assert.equal(replaced([...others(6), ...four.slice(1), { ...four[0], createdAt: null }]), null);
});

test("nothing is passed on when there is nothing to change, or it must stop", () => {
  const stops = [
    [runPlan(null), 0, /Nothing to change/],
    [runPlan(change("missing")), 1, /isn't published yet/],
    [runPlan({ ...change("new"), destructive: true }), 1, /remove a setting/],
    [runPlan({ destructive: true, changeSet: ["resource.delete"] }, { ALLOW_REMOVALS: "true" }), 1, /never does that/],
  ];
  for (const [run, status, says] of stops) {
    assert.equal(run.status, status);
    assert.match(run.summary, says);
    assert.equal(run.output, "");
    assert.equal(run.sealed, null);
  }
  assert.equal(runPlan({ ...change("new"), destructive: true }, { ALLOW_REMOVALS: "true" }).output, "changes=true\nold_backups=\n");
});

/** Stands in for Railway's API: two volumes, those in `full` with `kept` backups made by hand. Returns what was made. */
function fakeRailway(t, kept, full = ["paid-state"], name = (i) => `old-${i}`) {
  const made = [];
  made.deleted = [];
  const byHand = Array.from({ length: kept }, (_, i) => ({ id: `b${i}`, name: name(i), createdAt: new Date(i * 1000).toISOString(), usedMB: 1, scheduleId: null }));
  t.mock.method(console, "log", () => {});
  t.mock.method(globalThis, "fetch", async (_url, { body }) => {
    const { query, variables } = JSON.parse(body);
    const answer = () => {
      if (query.includes("projectToken")) return { projectToken: { environmentId: "env" } };
      if (query.includes("volumeInstances")) {
        return { environment: { volumeInstances: { edges: ["paid-state", "db-volume"].map((name) => ({ node: { id: name, volume: { name } } })) } } };
      }
      if (query.includes("volumeInstanceBackupCreate")) {
        made.push(variables);
        return { volumeInstanceBackupCreate: { workflowId: "w" } };
      }
      if (query.includes("volumeInstanceBackupDelete")) {
        assert.equal(made.length, 0, "room is made before the first backup");
        made.deleted.push(`${variables.id}/${variables.backup}`);
        return { volumeInstanceBackupDelete: { workflowId: "w" } };
      }
      const mine = made.filter((one) => one.id === variables.id).map((one) => ({ name: one.name, usedMB: 1, scheduleId: null }));
      return { volumeInstanceBackupList: [...(full.includes(variables.id) ? byHand : []).filter((one) => !made.deleted.includes(`${variables.id}/${one.id}`)), { name: "daily", usedMB: 1, scheduleId: "s" }, ...mine] };
    };
    return Response.json({ data: answer() });
  });
  return made;
}

test("every volume is backed up", async (t) => {
  const made = fakeRailway(t, BACKUPS_KEPT - 1);
  await backup({ BACKUP_NAME: "before-update-1-1" });
  assert.deepEqual(made.map((one) => one.id), ["paid-state", "db-volume"]);
});

test("no backup is made when one volume has no room for it", async (t) => {
  const made = fakeRailway(t, BACKUPS_KEPT);
  await assert.rejects(backup({ BACKUP_NAME: "before-update-1-1" }), /paid-state has no room/);
  assert.deepEqual([...made, ...made.deleted], []);
});

test("every full volume is named at once", async (t) => {
  const made = fakeRailway(t, BACKUPS_KEPT, ["paid-state", "db-volume"]);
  await assert.rejects(backup({ BACKUP_NAME: "before-update-1-1" }), /paid-state and db-volume have no room/);
  assert.deepEqual([...made, ...made.deleted], []);
});

test("a full volume's oldest update backup makes room, once a person has seen it named", async (t) => {
  const made = fakeRailway(t, BACKUPS_KEPT, ["paid-state"], (i) => `before-update-${i}-1`);
  await backup({ BACKUP_NAME: "before-update-20-1", OLD_BACKUPS: "paid-state/before-update-0-1" });
  assert.deepEqual(made.deleted, ["paid-state/b0"]);
  assert.deepEqual(made.map((one) => one.id), ["paid-state", "db-volume"]);
});

test("a backup nobody saw named is never deleted", async (t) => {
  const made = fakeRailway(t, BACKUPS_KEPT, ["paid-state"], (i) => `before-update-${i}-1`);
  for (const OLD_BACKUPS of [undefined, "", "db-volume/before-update-0-1", "paid-state/before-update-1-1"]) {
    await assert.rejects(backup({ BACKUP_NAME: "before-update-20-1", OLD_BACKUPS }), /paid-state\/before-update-0-1, which wasn't shown/);
  }
  assert.deepEqual([...made, ...made.deleted], []);
});

test("one volume that is stuck keeps the others' old backups", async (t) => {
  const made = fakeRailway(t, BACKUPS_KEPT, ["paid-state", "db-volume"], (i) => (i < UPDATES_KEPT ? `before-update-${i}-1` : `mine-${i}`));
  await assert.rejects(backup({ BACKUP_NAME: "before-update-20-1", OLD_BACKUPS: "paid-state/before-update-0-1" }), /paid-state and db-volume have no room/);
  assert.deepEqual([...made, ...made.deleted], []);
});

test("the workflow names its backups as the script expects, and hands over what was shown", () => {
  const workflow = readFileSync(new URL("../workflows/live-update.yml", import.meta.url), "utf8");
  assert.match(workflow, /BACKUP_NAME: before-update-\$\{\{ github\.run_number \}\}-\$\{\{ github\.run_attempt \}\}\n/);
  assert.match(workflow, /old_backups: \$\{\{ steps\.plan\.outputs\.old_backups \}\}/);
  assert.match(workflow, /OLD_BACKUPS: \$\{\{ needs\.plan\.outputs\.old_backups \}\}/);
});

test("the live project asks for the images that are published for the same files, and says so to the app", () => {
  const source = readFileSync(new URL("../../.railway/railway.ts", import.meta.url), "utf8");
  const lists = [...source.matchAll(/for \(const file of (\[[^\]]+\])\)/g)].map((found) => JSON.parse(found[1]));
  assert.deepEqual(lists, [WALLET_FILES, HELPER_FILES]);
  assert.deepEqual(DISCOVERY_FILES, [...HELPER_FILES, "deploy/config/discovery.toml"]);
  assert.match(source, /helperProgram\.update\(operatorList\)/);
  const said = /const running = JSON\.stringify\(\{([\s\S]*?)\n\}\);/.exec(source)[1];
  assert.deepEqual([...said.matchAll(/(\w+): (?:`|\w)/g)].map((found) => found[1]).sort(), Object.keys(parts).sort());
});
