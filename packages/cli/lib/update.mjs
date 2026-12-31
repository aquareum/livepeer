/**
 * Moves the Compose bundle to a numbered release, and back again when that release doesn't start (docs/updates.md).
 *
 *   build     everything new is made beside what runs, and nobody notices
 *   wait      until no video is being made, unless the engine stays up and they carry on
 *   copy      what belongs to the parts that change, with those stopped
 *   install   everything that changes but the app, then the app
 *   go back   to the old code, images and data, if any of it doesn't stay up
 *
 * A part that is the same in both versions is never stopped. The app opens last, so nothing anyone did can be on the new
 * version when it is taken away. How far it has got is kept in a file, so one that was cut off by a restart of the server
 * is put back by the next run.
 */
import { chmodSync, copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, utimesSync, writeFileSync } from "node:fs";
import path from "node:path";

/** Why an update can't be made here, for whoever asked for it. */
export class UpdateStopped extends Error {}

const journalOf = (dir) => path.join(dir, ".data/update.json");
const lockOf = (dir) => path.join(dir, ".data/update.lock");
/** One that is running touches its lock every few seconds. */
const running = (dir) => existsSync(lockOf(dir)) && Date.now() - statSync(lockOf(dir)).mtimeMs < 60_000;
/** Whether an update was cut off and nothing has put it back. One that couldn't be put back waits for a person. */
export const cutOff = (dir) => existsSync(journalOf(dir)) && !running(dir) && !JSON.parse(readFileSync(journalOf(dir), "utf8")).stuck;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** The database server and the file storage stay up: the first is what is copied from, and neither is changed by going back. */
const STAY_UP = ["db", "storage"];
/** What people and their money reach. They open once the rest is known to be well. */
export const LAST = ["app", "card-payments", "wallet"];
/** Never started by this: the helper that may be running it, and an image that is only built on. */
const LEFT_ALONE = ["updater", "engine-image"];
/** They do one thing as the rest starts, and end. Whatever needs one starts it. */
const ONE_OFF = ["migrate", "storage-init", "card-payments-db", "identity-db", "paid-state-owner"];
/** What a video is made through. If one of these changes, a video being made is lost, so all of them wait for it and go together. */
export const VIDEOS_NEED = ["engine", "signer", "clearinghouse"];
/**
 * What each part is made from that its settings in `deploy/compose.yaml` don't show, so that one that is the same in both
 * versions can be left running. A part that isn't here is always replaced.
 */
export const MADE_FROM = {
  db: [],
  storage: ["deploy/config/garage.toml"],
  engine: ["deploy/images/engine", "deploy/helper"],
  signer: ["deploy/config/signer.toml"],
  clearinghouse: ["deploy/config/clearinghouse.toml"],
  discovery: ["deploy/images/discovery", "deploy/helper", "deploy/config/discovery.toml"],
  // Its theme is drawn with the console's components.
  identity: ["deploy/images/identity", "packages/identity", "packages/ui", "pnpm-lock.yaml"],
};
/** Whose each database is. */
const DATABASES = { livepeer: "app", keycloak: "identity", card_payments: "card-payments" };
/** A model lets go of a video nobody has asked about for a minute. Above this size the app's records take too long to copy for that. */
const QUICK_TO_COPY = 2_000_000_000;
/** The payments' volume is copied and never put back by itself: a wallet that forgot what it had promised could promise it again. */
const VOLUMES = [{ name: "engine-data", of: "engine", back: true }, { name: "paid-state", of: "signer", back: false }];
const COPIES_KEPT = 3;
const HELD_IMAGE = "livepeer-before-update";

const numbers = (version) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(version)?.slice(1).map(Number) ?? null;
/** Below zero when `a` is older than `b`. */
export function compareVersions(a, b) {
  const [left, right] = [numbers(a), numbers(b)];
  for (let at = 0; at < 3; at++) if (left[at] !== right[at]) return left[at] - right[at];
  return 0;
}
export const isVersion = (version) => typeof version === "string" && numbers(version) !== null;

/** GitHub's address for a checkout that was cloned with an SSH key, which the helper hasn't got. */
export const readable = (origin) => origin.replace(/^(?:ssh:\/\/)?git@([^:/]+)[:/](.+)$/, "https://$1/$2");

export function updater({ root, dir, git, docker, compose, livepeer, readEnv, report = async () => undefined, askQuiet, healthy, say = () => undefined, pace = 1 }) {
  const folder = path.join(dir, ".data");
  const journalFile = journalOf(dir);
  const envFile = path.join(dir, ".env");
  const release = () => JSON.parse(readFileSync(path.join(root, "release.config.json"), "utf8"));

  // The version before this one kept nothing running, and didn't say so.
  const journal = () => (existsSync(journalFile) ? { kept: [], ...JSON.parse(readFileSync(journalFile, "utf8")) } : null);
  const keep = (state) => {
    mkdirSync(folder, { recursive: true });
    writeFileSync(`${journalFile}.new`, JSON.stringify(state));
    renameSync(`${journalFile}.new`, journalFile);
    return state;
  };
  const forget = () => rmSync(journalFile, { force: true });

  const must = async (doing, answer) => {
    const { ok, stdout, stderr } = await answer;
    if (!ok) throw new Error(`${doing}: ${(stderr || stdout).trim().split("\n").at(-1) || "it stopped without saying why"}`);
    return stdout.trim();
  };

  const services = async () => {
    const text = await must("the running services couldn't be read", compose(["ps", "--all", "--format", "json"]));
    return text.split("\n").filter(Boolean).flatMap((line) => JSON.parse(line)).map(({ Service, State, Health, ExitCode, Image, ID }) => ({ service: Service, state: State, health: Health ?? "", exit: ExitCode, image: Image, id: ID }));
  };

  /** Waits until each has been up for a while, and answers with the first that isn't. A one-off that ended well is up. */
  const settled = async (wanted, seconds = 240) => {
    let steady = 0;
    let trouble = null;
    for (let left = Math.ceil(seconds / 3); left > 0; left--) {
      const now = await services();
      trouble = wanted.map((name) => ({ name, found: now.find(({ service }) => service === name) })).find(({ found }) => !found || !((found.state === "running" && ["", "healthy"].includes(found.health)) || (found.state === "exited" && found.exit === 0)))?.name ?? null;
      steady = trouble ? 0 : steady + 1;
      // One that starts and falls over is up for a moment each time.
      if (steady >= 5) return null;
      await wait(3000 * pace);
    }
    return trouble ?? "a service";
  };

  /** Which release to move to, checked here and never taken on anyone's word: published, on main, and after what runs. */
  async function find(to) {
    if (!existsSync(path.join(root, ".git"))) throw new UpdateStopped("This folder isn't a git checkout, so it can't be updated from here.");
    if (readEnv().DATABASE_URL) throw new UpdateStopped("This instance keeps its records in a database of your own, which can't be copied from here. Back it up, then run: git pull && ./livepeer upgrade");
    if (await must("git couldn't read this folder", git(["status", "--porcelain", "--untracked-files=no"]))) throw new UpdateStopped("Files that came with Livepeer were changed here, and an update would lose that. Undo or commit the changes first. `git status` lists them.");
    const origin = readable(await must("git has no address to update from", git(["remote", "get-url", "origin"])));
    const shallow = (await must("git couldn't read this folder", git(["rev-parse", "--is-shallow-repository"]))) === "true";
    await must("the new version couldn't be downloaded", git(["fetch", "--quiet", "--no-tags", "--force", ...(shallow ? ["--unshallow"] : []), origin, "+refs/heads/main:refs/livepeer/main", "+refs/tags/v*:refs/livepeer/tags/v*"]));
    const names = (await must("git couldn't list the versions", git(["for-each-ref", "--format=%(refname:lstrip=3)", "refs/livepeer/tags"]))).split("\n").filter(isVersion).sort(compareVersions);
    const name = to ? names.find((each) => compareVersions(each, to) === 0) : names.at(-1);
    if (!name) throw new UpdateStopped(to ? `There is no published version ${to}.` : "No version has been published yet.");
    const ref = `refs/livepeer/tags/${name}`;
    const commit = await must("the new version couldn't be read", git(["rev-parse", `${ref}^{commit}`]));
    if (!(await git(["merge-base", "--is-ancestor", commit, "refs/livepeer/main"])).ok) throw new UpdateStopped(`Version ${name.slice(1)} isn't on Livepeer's main branch, so it wasn't installed.`);
    if ((await git(["merge-base", "--is-ancestor", commit, "HEAD"])).ok) return null;
    if (!(await git(["merge-base", "--is-ancestor", "HEAD", commit])).ok) throw new UpdateStopped("This copy has commits of its own, so it can't be moved to a published version by itself.");
    const next = JSON.parse(await must("the new version couldn't be read", git(["show", `${ref}:release.config.json`])));
    if (compareVersions(next.version, name) !== 0) throw new UpdateStopped(`Version ${name.slice(1)} calls itself ${next.version}, so it wasn't installed.`);
    const { version } = release();
    if (next.updatesFrom && compareVersions(version, next.updatesFrom) < 0) throw new UpdateStopped(`Version ${next.version} can't be installed by itself over ${version}. Its release notes say what to do.`);
    return { version: next.version, commit };
  }

  /** The code, settings and images as they were. Nothing that runs is touched. */
  async function putFilesBack(state) {
    await must("the old version's files couldn't be put back", git(["reset", "--quiet", "--keep", state.from.commit]));
    copyFileSync(state.env, envFile);
    chmodSync(envFile, 0o600);
    for (const { service, image } of state.images) await must(`the old ${service} couldn't be put back`, docker(["tag", `${HELD_IMAGE}:${service}`, image]));
  }

  const asPostgres = (query) => must("the databases couldn't be read", compose(["exec", "-T", "db", "psql", "-U", "livepeer", "-d", "postgres", "-tAc", query]));

  /** What the settings say of each part, and a mark that changes with them. */
  async function parts() {
    const reading = "the services couldn't be read";
    const [hashes, text] = await Promise.all([must(reading, compose(["config", "--hash", "*"])), must(reading, compose(["config", "--format", "json"]))]);
    const { services: all, networks, volumes } = JSON.parse(text);
    return { shared: JSON.stringify([networks, volumes]), of: Object.fromEntries(hashes.split("\n").map((line) => line.split(" ")).map(([name, hash]) => [name, { hash, build: JSON.stringify(all[name]?.build ?? null), joined: String(all[name]?.network_mode ?? "").startsWith("service:") }])) };
  }

  /** The parts that run now and are the same in the new version. */
  async function unchanged(up, before, commits) {
    const after = await parts();
    if (after.shared !== before.shared) return [];
    const same = [];
    for (const { service, id } of up) {
      const [was, is] = [before.of[service], after.of[service]];
      const from = MADE_FROM[service];
      if (!from || !was || !is || was.hash !== is.hash || was.build !== is.build) continue;
      // Settings changed by hand and not applied yet would replace it. Compose marks one that joins another's network by that one's id, so its own can't be compared.
      if (!is.joined && (await must(`the running ${service} couldn't be read`, docker(["inspect", "--format", '{{index .Config.Labels "com.docker.compose.config-hash"}}', id]))) !== is.hash) continue;
      if (from.length > 0 && !(await git(["diff", "--quiet", commits.from, commits.to, "--", ...from])).ok) continue;
      same.push(service);
    }
    const whole = VIDEOS_NEED.every((name) => same.includes(name) || !up.some(({ service }) => service === name));
    return whole ? same : same.filter((name) => !VIDEOS_NEED.includes(name));
  }

  /** Copies what belongs to these parts, on top of what was copied before. */
  async function copy(state, of) {
    mkdirSync(state.copy, { recursive: true, mode: 0o700 });
    const databases = (await asPostgres("SELECT datname FROM pg_database")).split("\n").filter((name) => of.includes(DATABASES[name]));
    for (const name of databases) {
      await must(`the database ${name} couldn't be copied`, compose(["exec", "-T", "db", "pg_dump", "-U", "livepeer", "-Fc", "-Z1", "-f", `/tmp/${name}.dump`, name]));
      await must(`the database ${name} couldn't be copied`, compose(["cp", `db:/tmp/${name}.dump`, path.join(state.copy, `${name}.dump`)]));
      chmodSync(path.join(state.copy, `${name}.dump`), 0o600);
      await compose(["exec", "-T", "db", "rm", "-f", `/tmp/${name}.dump`]);
    }
    const volumes = [];
    for (const { name, of: whose } of VOLUMES) {
      if (!of.includes(whose) || !(await docker(["volume", "inspect", `livepeer_${name}`])).ok) continue;
      await must(`${name} couldn't be copied`, docker(["run", "--rm", "--network", "none", "-v", `livepeer_${name}:/from:ro`, "-v", `${state.copy}:/to`, "postgres:17-alpine", "sh", "-c", `tar -czf /to/${name}.tgz -C /from . && chown $(stat -c %u:%g /to) /to/${name}.tgz && chmod 600 /to/${name}.tgz`]));
      volumes.push(name);
    }
    return { databases: [...(state.copied?.databases ?? []), ...databases], volumes: [...(state.copied?.volumes ?? []), ...volumes] };
  }

  async function putDataBack({ copied, copy: from }) {
    for (const name of copied.databases) {
      const inside = `/tmp/${name}.dump`;
      await must(`the database ${name} couldn't be put back`, compose(["cp", path.join(from, `${name}.dump`), `db:${inside}`]));
      const steps = [["dropdb", "-U", "livepeer", "--maintenance-db", "postgres", "--if-exists", "--force", name], ["createdb", "-U", "livepeer", "--maintenance-db", "postgres", name], ["pg_restore", "-U", "livepeer", "--exit-on-error", "-d", name, inside]];
      for (const step of steps) await must(`the database ${name} couldn't be put back`, compose(["exec", "-T", "-u", "root", "db", ...step]));
      await compose(["exec", "-T", "-u", "root", "db", "rm", "-f", inside]);
    }
    for (const { name, back } of VOLUMES) {
      if (!back || !copied.volumes.includes(name)) continue;
      await must(`${name} couldn't be put back`, docker(["run", "--rm", "--network", "none", "-v", `livepeer_${name}:/to`, "-v", `${from}:/from:ro`, "postgres:17-alpine", "sh", "-c", `find /to -mindepth 1 -delete && tar -xzf /from/${name}.tgz -C /to`]));
    }
  }

  const stop = async (which) => {
    const up = (await services()).filter(({ service, state }) => which(service) && !STAY_UP.includes(service) && !LEFT_ALONE.includes(service) && ["running", "restarting"].includes(state)).map(({ service }) => service);
    if (up.length > 0) await must("the running version couldn't be stopped", compose(["stop", ...up]));
  };

  /** Everything as it was before the update, with nothing left of it. The app is told as soon as it answers, so that it can go on with its videos. */
  async function goBack(state, why) {
    say(`Going back to ${state.from.version}`);
    await putFilesBack(state);
    await stop((service) => !state.kept.includes(service));
    await must("the database couldn't be started", compose(["up", "-d", "--no-build", "--no-deps", "db"]));
    if (await settled(["db"], 60)) throw new Error("the database didn't start");
    if (state.copied) await putDataBack(state);
    await must("the old version couldn't be started", compose(["up", "-d", "--no-build", ...state.services]));
    if (!(await healthy(180))) throw new Error("the old version didn't answer");
    await report("went_back", { version: state.to.version, why });
    const down = await settled(state.services);
    if (down) throw new Error(`${down} didn't start`);
    // The helper too, where there is one. This runs beside it, not in it.
    if ((await services()).some(({ service }) => service === "updater")) await compose(["up", "-d", "--no-build", "--no-deps", "updater"]);
  }

  function clearOldCopies() {
    const all = path.join(folder, "before-update");
    if (!existsSync(all)) return;
    for (const old of readdirSync(all).sort().slice(0, -COPIES_KEPT)) rmSync(path.join(all, old), { recursive: true, force: true });
  }

  /** Runs one thing at a time: two updates would each undo the other. */
  async function alone(doing) {
    if (running(dir)) throw new UpdateStopped("An update is already running here.");
    mkdirSync(folder, { recursive: true });
    writeFileSync(lockOf(dir), "");
    const beat = setInterval(() => utimesSync(lockOf(dir), new Date(), new Date()), 5000);
    try {
      return await doing();
    } finally {
      clearInterval(beat);
      rmSync(lockOf(dir), { force: true });
    }
  }

  /** Puts back what an update that was cut off left. Answers with what became of it, or null when there was none. */
  async function recover() {
    const state = journal();
    if (!state) return null;
    say(`An update to ${state.to.version} was cut off`);
    if (state.phase === "installing") {
      await goBack(state, "The server restarted in the middle of it");
      forget();
      return "went_back";
    }
    await putFilesBack(state);
    // Stopped for the copy, and not started since.
    if (state.phase === "copying") await must("the old version couldn't be started", compose(["up", "-d", "--no-build", ...state.services]));
    forget();
    await report("failed", { version: state.to.version, why: "The server restarted before it was installed" });
    return "failed";
  }

  /** `now` doesn't wait for videos being made. Answers with how it ended: `current`, `done`, `went_back`, `failed` or `cancelled`. */
  async function update({ to, now = false } = {}) {
    const left = await recover();
    // Asked for by whoever finds it cut off, and not to try the same version again straight away.
    if (left && !to) return { outcome: left, version: null };
    let state = null;
    let network = [];
    const end = async (outcome, why) => {
      forget();
      await report(outcome, { version: state?.to.version ?? to, ...(why ? { why } : {}) });
      return { outcome, version: state?.to.version ?? to ?? null, ...(why ? { why } : {}) };
    };
    try {
      const target = await find(to);
      if (!target) return await end("current");
      const from = { version: release().version, commit: await must("git couldn't read this folder", git(["rev-parse", "HEAD"])) };
      const running = (await services()).filter(({ service }) => !LEFT_ALONE.includes(service));
      if (!running.some(({ service, state: is }) => service === "app" && is === "running")) throw new UpdateStopped("Livepeer isn't running here. Start it with ./livepeer setup, then update.");
      state = { phase: "building", from, to: target, services: running.map(({ service }) => service), kept: [], images: [], env: path.join(dir, ".env.before-update") };
      network = state.services.includes("engine") ? ["--network"] : [];
      copyFileSync(envFile, state.env);
      chmodSync(state.env, 0o600);
      // One that ran once and stopped, as the migrations do, may be from an image that has been replaced since. What runs decides.
      const up = ({ state: is }) => is === "running";
      for (const each of [...running.filter(up), ...running.filter((one) => !up(one))]) {
        const { service, id } = each;
        const [imageId, image] = (await must(`the ${service} image couldn't be kept`, docker(["inspect", "--format", "{{.Image}} {{.Config.Image}}", id]))).split(" ");
        if (state.images.some((kept) => kept.image === image)) continue;
        const held = docker(["tag", imageId, `${HELD_IMAGE}:${service}`]);
        if (!up(each) && !(await held).ok) continue;
        await must(`the ${service} image couldn't be kept`, held);
        state.images.push({ service, image });
      }
      const before = await parts();
      keep(state);
      say(`Getting ${target.version} ready. Everything keeps running`);
      await report("building", { version: target.version });
      await must("the new version's files couldn't be put in place", git(["reset", "--quiet", "--keep", target.commit]));
      await must(`${target.version} couldn't be built`, livepeer(["upgrade", "--build-only", ...network]));

      const kept = await unchanged(running.filter(up), before, { from: from.commit, to: target.commit });
      // Built again from the same parts it can still count as another image, which would replace it.
      for (const { service, image } of state.images) if (kept.includes(service)) await must(`the ${service} image couldn't be kept`, docker(["tag", `${HELD_IMAGE}:${service}`, image]));
      state = keep({ ...state, kept });
      const carryOn = VIDEOS_NEED.some((name) => kept.includes(name)) && Number(await asPostgres("SELECT pg_database_size('livepeer')")) < QUICK_TO_COPY;
      if (carryOn) say("The engine doesn't change, so it keeps running and videos carry on");

      if (!now) {
        let told = null;
        for (let silent = 0; ; ) {
          const answer = await askQuiet(target.version, carryOn);
          if (answer?.cancelled) {
            await putFilesBack(state);
            return await end("cancelled");
          }
          if (answer?.go) break;
          silent = answer ? 0 : silent + 1;
          if (silent > 60) throw new UpdateStopped("The console stopped answering, so it wasn't known whether a video was being made. To update anyway, run: ./livepeer update --now");
          if (answer && answer.making !== told) say(`Waiting for ${answer.making === 1 ? "a job" : `${answer.making} jobs`} to finish`);
          told = answer?.making ?? told;
          await wait(5000 * pace);
        }
      }
    } catch (error) {
      // Nothing that runs was touched yet.
      if (state) await putFilesBack(state);
      return await end("failed", error.message);
    }

    // With the engine up, the rest is replaced while the app still runs, so that the app is away for as short as it can be.
    const rest = (service) => !LAST.includes(service) && !state.kept.includes(service);
    const groups = VIDEOS_NEED.some((name) => state.kept.includes(name)) ? [rest, (service) => LAST.includes(service)] : [(service) => !state.kept.includes(service)];
    try {
      say("Installing");
      await report("installing", { version: state.to.version });
      state = keep({ ...state, phase: "copying", copy: path.join(folder, "before-update", `${new Date().toISOString().slice(0, 19).replaceAll(":", "-")}-${state.from.version}`) });
      const known = (await must("the new version couldn't be read", compose(["config", "--services"]))).split("\n").filter(Boolean);
      for (const group of groups) {
        const first = known.filter((service) => group(service) && rest(service) && ![...LEFT_ALONE, ...ONE_OFF].includes(service));
        const theirs = state.services.filter(group);
        if (first.length === 0 && !theirs.some((service) => LAST.includes(service))) continue;
        await stop(group);
        state = keep({ ...state, copied: await copy(state, theirs) });
        state = keep({ ...state, phase: "installing" });
        if (first.length === 0) continue;
        await must(`${state.to.version} didn't start`, compose(["up", "-d", "--no-build", ...first]));
        const down = await settled(first);
        if (down) throw new Error(`${down} didn't start`);
      }
      await must(`${state.to.version} didn't start`, livepeer(["upgrade", "--built", ...network]));
    } catch (error) {
      // What to run about it was advice for the version that is gone.
      const why = error.message.replace(/\. Run: .*$/s, "");
      if (state.phase === "copying") {
        await putFilesBack(state);
        await must("the old version couldn't be started", compose(["up", "-d", "--no-build", ...state.services]));
        await healthy(180);
        return await end("failed", error.message);
      }
      try {
        await goBack(state, why);
      } catch (worse) {
        // Kept, so that running it again tries again.
        keep({ ...state, stuck: true });
        const both = `${error.message}. Going back didn't work either: ${worse.message}. A copy of everything from before is in ${state.copy}`;
        await report("failed", { version: state.to.version, why: both });
        return { outcome: "stuck", version: state.to.version, why: both };
      }
      forget();
      return { outcome: "went_back", version: state.to.version, why };
    }
    clearOldCopies();
    return await end("done");
  }

  return { update: (options) => alone(() => update(options)), recover: () => alone(recover) };
}

/** Asks the app over and over whether its owner wants an update, and starts one. It listens on nothing. */
export async function listen({ ask, start, failed, unfinished = () => false, say, pace = 1, rounds = Infinity }) {
  for (let round = 0; round < rounds; round++) {
    // The server restarted in the middle of one, so the app may not be there to ask.
    if (unfinished()) {
      say("An update was cut off, so it is being put back");
      await start(null);
      await wait(60_000 * pace);
      continue;
    }
    const answer = await ask();
    if (answer && isVersion(answer.install)) {
      say(`An owner asked for ${answer.install}`);
      const { ok, stderr } = await start(answer.install);
      if (!ok) {
        const why = stderr.trim().split("\n").at(-1) || "Docker didn't say why";
        say(`It couldn't be started: ${why}`);
        await failed(answer.install, `The helper on the server couldn't start it: ${why}`);
      }
    }
    await wait(5000 * pace);
  }
}
