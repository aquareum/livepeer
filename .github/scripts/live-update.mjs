// The steps of the "Update the live site" workflow that talk to Railway (docs/railway.md, "Updating from GitHub").
//
//   node live-update.mjs guard    the environment that holds the key still asks for approval, and only for main
//   node live-update.mjs plan     what would change, changing nothing; sealed in $PLAN for the next job
//   node live-update.mjs backup   a backup of every volume, finished before this returns
//   node live-update.mjs apply    exactly the plan that was sealed, then waits for every service to be running
//
// The repository is public, and so are a run's log and files. Railway's own plan hides the value of every
// variable, but a saved plan may hold them, so it leaves the job only encrypted.
import { spawnSync } from "node:child_process";
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from "node:crypto";
import { appendFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { pathToFileURL } from "node:url";

const RAILWAY_API = "https://backboard.railway.com/graphql/v2";
/** Railway keeps ten backups made by hand for each volume and refuses the next. */
export const BACKUPS_KEPT = 10;

const VOLUMES = `query ($id: String!) { environment(id: $id) { volumeInstances(first: 100) { edges { node { id volume { name } } } } } }`;
const BACKUPS = `query ($id: String!) { volumeInstanceBackupList(volumeInstanceId: $id) { name usedMB referencedMB scheduleId } }`;
const BACK_UP = `mutation ($id: String!, $name: String) { volumeInstanceBackupCreate(volumeInstanceId: $id, name: $name) { workflowId } }`;
const SERVICES = `query ($id: String!) { environment(id: $id) { serviceInstances(first: 100) { edges { node { serviceName latestDeployment { status } } } } } }`;

/** What is wrong with how the environment is protected, as GitHub describes it. Empty when nothing is. */
export function unprotected(environment, branches) {
  const wrong = [];
  const reviewers = environment.protection_rules?.find((rule) => rule.type === "required_reviewers");
  if (!reviewers?.reviewers?.length) wrong.push("turn on Required reviewers and add yourself");
  if (environment.can_admins_bypass !== false) wrong.push("turn off Allow administrators to bypass configured protection rules");
  const names = branches.map((branch) => `${branch.type ?? "branch"}:${branch.name}`);
  if (environment.deployment_branch_policy?.custom_branch_policies !== true || names.join() !== "branch:main") {
    wrong.push("under Deployment branches and tags, choose Selected branches and tags and allow only main");
  }
  return wrong;
}

const keyFor = (secret, salt) => Buffer.from(hkdfSync("sha256", secret, salt, "live-update-plan", 32));

export function seal(text, secret) {
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyFor(secret, salt), iv);
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return Buffer.concat([salt, iv, cipher.getAuthTag(), body]);
}

export function open(sealed, secret) {
  const decipher = createDecipheriv("aes-256-gcm", keyFor(secret, sealed.subarray(0, 16)), sealed.subarray(16, 28));
  decipher.setAuthTag(sealed.subarray(28, 44));
  return Buffer.concat([decipher.update(sealed.subarray(44)), decipher.final()]).toString("utf8");
}

const strings = (value) =>
  typeof value === "string" ? [value] : value && typeof value === "object" ? Object.values(value).flatMap(strings) : [];

/**
 * Whether a saved plan removes anything: "nothing", "settings", or "resources" (a service, a volume or a
 * database). A plan that doesn't say counts as removing something.
 */
export function removals(plan) {
  if (strings(plan.changeSet).includes("resource.delete")) return "resources";
  const said = plan.destructive;
  const none = said === false || said === 0 || (Array.isArray(said) && said.length === 0);
  return none ? "nothing" : "settings";
}

/** The images of ours a saved plan moves to. */
export function images(plan, registry) {
  return [...new Set(strings(plan.changeSet).filter((text) => text.startsWith(`${registry}/`) && /:[^/]+$/.test(text)))];
}

export const finished = (backup) => Boolean(backup && (backup.usedMB || backup.referencedMB));

/** Where the services are: "ready", "waiting" or the names of those that failed. */
export function progress(services) {
  const failed = services.filter((s) => ["FAILED", "CRASHED"].includes(s.latestDeployment?.status)).map((s) => s.serviceName);
  if (failed.length > 0) return failed;
  // A skipped or removed deployment, or none, isn't on its way up: the app's is skipped when CI fails on main. One that is
  // WAITING waits for every run on its commit, this one included, so waiting for it here would hold both up until both gave up.
  const settled = ["SUCCESS", "SLEEPING", "SKIPPED", "REMOVED", "WAITING", undefined];
  return services.every((s) => settled.includes(s.latestDeployment?.status)) ? "ready" : "waiting";
}

/** The services whose new deployment Railway holds back until the runs on its commit have finished. */
export const held = (services) => services.filter((s) => s.latestDeployment?.status === "WAITING").map((s) => s.serviceName);

async function railwayApi(query, variables) {
  const response = await fetch(RAILWAY_API, {
    method: "POST",
    headers: { "content-type": "application/json", "Project-Access-Token": process.env.RAILWAY_TOKEN },
    body: JSON.stringify({ query, variables }),
  });
  const answer = await response.json().catch(() => ({}));
  if (!response.ok || answer.errors) {
    throw new Error(`Railway refused: ${answer.errors?.map((error) => error.message).join("; ") ?? response.status}`);
  }
  return answer.data;
}

async function environmentId() {
  return (await railwayApi("query { projectToken { environmentId } }", {})).projectToken.environmentId;
}

const nodes = (connection) => connection.edges.map((edge) => edge.node);

async function volumesOf() {
  return nodes((await railwayApi(VOLUMES, { id: await environmentId() })).environment.volumeInstances);
}

async function backupsOf(volume) {
  return (await railwayApi(BACKUPS, { id: volume.id })).volumeInstanceBackupList;
}

/** What to say about every volume with no room for one more backup made by hand. Empty when each has room. */
async function noRoom(volumes) {
  const full = [];
  for (const volume of volumes) {
    const kept = (await backupsOf(volume)).filter((made) => !made.scheduleId).length;
    if (kept >= BACKUPS_KEPT) full.push(volume.volume.name);
  }
  if (full.length === 0) return "";
  const names = new Intl.ListFormat("en").format(full);
  return `${names} ${full.length === 1 ? "has" : "have"} no room for another backup: Railway keeps ${BACKUPS_KEPT} made by hand for each volume. In Railway, delete an old one from each volume named here`;
}

function railway(args, allowed = [0]) {
  // Railway's SDK asks whatever `_` names for its version, taking it for Railway's command. The shell set it to node.
  const env = { ...process.env, NO_COLOR: "1", _: "railway" };
  const { status, stdout, stderr, error } = spawnSync("railway", args, { encoding: "utf8", env });
  if (error) throw error;
  const said = `${stdout}${stderr}`.trim();
  console.log(said);
  if (!allowed.includes(status)) throw new Error(`railway ${args.slice(0, 2).join(" ")} failed`);
  return { status, said };
}

function summary(text) {
  if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, `${text}\n`);
}

/** Runs with a plan's path in a folder of its own, outside the checkout, and leaves nothing behind. */
async function withFile(run) {
  const folder = mkdtempSync(join(tmpdir(), "plan-"));
  try {
    return await run(join(folder, "plan.json"));
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

async function guard({ REPO, ENVIRONMENT, GH_TOKEN }) {
  const ask = async (path) => {
    const response = await fetch(`https://api.github.com/repos/${REPO}/environments/${ENVIRONMENT}${path}`, {
      headers: { authorization: `Bearer ${GH_TOKEN}`, accept: "application/vnd.github+json" },
    });
    if (!response.ok) throw new Error(`GitHub answered ${response.status} when asked how "${ENVIRONMENT}" is protected.`);
    return response.json();
  };
  const environment = await ask("");
  const custom = environment.deployment_branch_policy?.custom_branch_policies === true;
  const wrong = unprotected(environment, custom ? (await ask("/deployment-branch-policies")).branch_policies : []);
  if (wrong.length > 0) throw new Error(`The key isn't protected well enough to use. In Settings, Environments, ${ENVIRONMENT}: ${wrong.join("; ")}.`);
}

async function plan({ RAILWAY_TOKEN, PLAN, GITHUB_OUTPUT, ALLOW_REMOVALS, REGISTRY, ORG }) {
  await withFile(async (path) => {
    const { status, said } = railway(["config", "plan", "--detailed-exit-code", "--out", path], [0, 2]);
    if (status === 0) {
      summary("## Nothing to change\n\nThe live site already matches `main`.");
      return;
    }
    const text = readFileSync(path, "utf8");
    const saved = JSON.parse(text);
    const removed = removals(saved);
    summary(`## What would change\n\n~~~text\n${said.replaceAll("~~~", "")}\n~~~\n`);
    if (removed === "resources") {
      throw new Error("This would delete a service, a volume or a database. This workflow never does that. Check the flags in the workflow, or do it in Railway.");
    }
    if (removed === "settings" && ALLOW_REMOVALS !== "true") {
      throw new Error("This would remove a setting. If that is expected, start again with \"Allow settings to be removed\" ticked.");
    }
    for (const image of images(saved, `${REGISTRY}/${ORG}`)) {
      if (spawnSync("docker", ["manifest", "inspect", image], { stdio: "ignore" }).status !== 0) {
        throw new Error(`${image} isn't published yet. Wait for the Images workflow on main to finish, then start again.`);
      }
    }
    const full = await noRoom(await volumesOf());
    writeFileSync(PLAN, seal(text, RAILWAY_TOKEN));
    appendFileSync(GITHUB_OUTPUT, "changes=true\n");
    if (full) {
      // Not a failure: once there is room, this same plan can be approved, with no need to start again.
      console.log(`::warning::${full}, before approving the next step.`);
      summary(`## Before you approve\n\n${full}. The next step stops before changing anything until there is room.\n`);
    }
    summary("Nothing has changed yet. **Approve the next step to back up and make exactly these changes**, or reject it to leave the live site as it is.");
  });
}

export async function backup({ BACKUP_NAME: name }) {
  const volumes = await volumesOf();
  if (volumes.length === 0) throw new Error("Railway listed no volumes, so there is nothing to back up. Nothing was changed.");
  // Checked again, since backups may have been made since the plan. Every volume comes before the first backup, so a
  // full one doesn't leave half a set.
  const full = await noRoom(volumes);
  if (full) throw new Error(`${full}, then run this step again. Nothing was changed.`);
  for (const volume of volumes) await railwayApi(BACK_UP, { id: volume.id, name });
  for (const volume of volumes) {
    const until = Date.now() + 10 * 60_000;
    while (!finished((await backupsOf(volume)).find((made) => made.name === name))) {
      if (Date.now() > until) throw new Error(`The backup of ${volume.volume.name} didn't finish in ten minutes. Nothing was changed.`);
      await sleep(5_000);
    }
    console.log(`Backed up ${volume.volume.name}`);
  }
  summary(`## Backed up\n\n${volumes.map((v) => `- ${v.volume.name}`).join("\n")}\n\nEach is named \`${name}\` in Railway.\n`);
}

async function apply({ RAILWAY_TOKEN, PLAN, ALLOW_REMOVALS }) {
  await withFile(async (path) => {
    writeFileSync(path, open(readFileSync(PLAN), RAILWAY_TOKEN), { mode: 0o600 });
    railway(["config", "apply", "--plan", path, "--yes", ...(ALLOW_REMOVALS === "true" ? ["--confirm-destructive"] : [])]);
  });
  const id = await environmentId();
  const until = Date.now() + 20 * 60_000;
  // Until Railway starts a new deployment the old one still says it is fine, so ready has to last a minute.
  let services = [];
  for (let steady = 0; steady < 3; ) {
    await sleep(20_000);
    services = nodes((await railwayApi(SERVICES, { id })).environment.serviceInstances);
    const now = progress(services);
    steady = now === "ready" ? steady + 1 : 0;
    if (Array.isArray(now)) throw new Error(`The changes were made, but these didn't start: ${now.join(", ")}. To go back, see docs/railway.md, "Going back".`);
    if (Date.now() > until) throw new Error("The changes were made, but some services were still starting after 20 minutes. Look in Railway.");
  }
  const next = held(services);
  summary(
    next.length === 0
      ? "## Done\n\nEvery service is running."
      : `## Done\n\nEvery other service is running. Railway restarts ${next.join(", ")} with the changes once this run and any other on this commit have finished, and skips it if one failed. Check there that it did.`,
  );
}

const STEPS = { guard, plan, backup, apply };

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  try {
    const step = STEPS[process.argv[2]];
    if (!step) throw new Error(`Say one of ${Object.keys(STEPS).join(", ")}.`);
    await step(process.env);
  } catch (error) {
    const said = String(error.message).replace(/\s+/g, " ");
    console.log(`::error::${said}`);
    summary(`## Stopped\n\n${said}`);
    process.exitCode = 1;
  }
}
