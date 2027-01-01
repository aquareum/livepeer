import { execFileSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

import { build, type BuildOptions } from "esbuild";

import { isBuilt, programsFolder } from "../../../packages/network/lib/programs.mjs";

/** Puts the app together in `dist`: its own code, and the instance's two servers, its own and Studio's. `--app` leaves those as they were.
 * What makes real videos is put in when it has been built (`livepeer-network build`, packages/network/README.md). */
const here = path.join(import.meta.dirname, "..");
const dist = path.join(here, "dist");

const common: BuildOptions = { bundle: true, platform: "node", target: "node24", external: ["electron"], outdir: dist, logLevel: "warning" };
await build({ ...common, entryPoints: [path.join(here, "src/main.ts")], format: "esm", outExtension: { ".js": ".mjs" } });
// A sandboxed page's own script can't be a module.
await build({ ...common, entryPoints: [path.join(here, "src/preload.ts")], format: "cjs", outExtension: { ".js": ".cjs" } });

/** The programs that find GPUs and pay them, with the bundle's settings for them. Without them the app has sample data only. */
const network = path.join(dist, "network");
rmSync(network, { recursive: true, force: true });
if (!isBuilt()) console.log("The programs that make real videos aren't built, so the app has sample data only.");
else {
  mkdirSync(network, { recursive: true });
  cpSync(programsFolder(), path.join(network, "programs"), { recursive: true, verbatimSymlinks: true });
  for (const name of ["clearinghouse.toml", "discovery.toml", "signer.toml"]) cpSync(path.join(here, "../../deploy/config", name), path.join(network, "config", name));
  // Told that it isn't the file that was started, or the bundle's own program, which is part of it, would take itself for that.
  await build({ ...common, entryPoints: [path.join(here, "../../packages/network/bin/set-aside.mjs")], outdir: network, format: "esm", outExtension: { ".js": ".mjs" }, define: { "import.meta.url": '"file:///in-the-app"' } });
}

/** Laid out as in the instance's image, with one set of packages for both servers. */
const to = path.join(dist, "gateway");
if (!process.argv.includes("--app") || !existsSync(to)) {
  const building = (name: string) => execFileSync("pnpm", ["--filter", `@livepeer/${name}`, "build"], { cwd: here, stdio: "inherit", env: { ...process.env, MOCK_ONLY: "1" }, shell: process.platform === "win32" });
  rmSync(to, { recursive: true, force: true });
  for (const name of ["web", "studio"]) {
    building(name);
    const from = path.join(here, "..", name);
    const built = path.join(from, ".next/standalone");
    const app = path.join(to, "apps", name);
    // pnpm keeps packages behind links, which don't survive being put in an app. The servers need few, so they are laid out flat.
    cpSync(path.join(built, "apps", name), app, { recursive: true, filter: (one) => path.basename(one) !== "node_modules" });
    cpSync(path.join(from, ".next/static"), path.join(app, ".next/static"), { recursive: true });
    cpSync(path.join(from, "public"), path.join(app, "public"), { recursive: true });
    const shared = path.join(built, "node_modules/.pnpm/node_modules");
    for (const one of readdirSync(shared).flatMap((entry) => (entry.startsWith("@") ? readdirSync(path.join(shared, entry)).map((inner) => `${entry}/${inner}`) : [entry]))) {
      // For resizing pictures on a server, made for one kind of computer, and for searching memories by meaning, whose model isn't in the app.
      if (/^(sharp|detect-libc|semver|@img\/.*|onnxruntime-.*)$/.test(one)) continue;
      cpSync(path.join(shared, one), path.join(to, "node_modules", one), { recursive: true, dereference: true });
    }
  }
  // The names a few packages go by in the built server.
  const renamed = path.join(here, "../web/.next/standalone/apps/web/.next/node_modules");
  for (const one of readdirSync(renamed)) cpSync(path.join(renamed, one), path.join(to, "node_modules", one), { recursive: true, dereference: true });
  // The lettering of a statement's PDF, which is read from where the server runs.
  cpSync(path.join(here, "../web/node_modules/@fontsource/inter/files"), path.join(to, "apps/web/node_modules/@fontsource/inter/files"), { recursive: true, dereference: true, filter: (one) => !/files\/.*\.(?!woff$)|italic|inter-.*-(?![46]00-)\d00-/.test(one) });
  cpSync(path.join(here, "../web/start.mjs"), path.join(to, "apps/web/start.mjs"));
  cpSync(path.join(here, "../../packages/db/migrations"), path.join(to, "migrations"), { recursive: true });
}
