import { execFileSync } from "node:child_process";
import { cpSync, existsSync, readdirSync, rmSync } from "node:fs";
import path from "node:path";

import { build, type BuildOptions } from "esbuild";

/** Puts the app together in `dist`: its own code, and Studio built as a server beside it. `--app` leaves Studio as it was. */
const here = path.join(import.meta.dirname, "..");
const studio = path.join(here, "../studio");
const dist = path.join(here, "dist");

const common: BuildOptions = { bundle: true, platform: "node", target: "node24", external: ["electron"], outdir: dist, logLevel: "warning" };
await build({ ...common, entryPoints: [path.join(here, "src/main.ts")], format: "esm", outExtension: { ".js": ".mjs" } });
// A sandboxed page's own script can't be a module.
await build({ ...common, entryPoints: [path.join(here, "src/preload.ts")], format: "cjs", outExtension: { ".js": ".cjs" } });

const to = path.join(dist, "studio");
if (!process.argv.includes("--app") || !existsSync(to)) {
  execFileSync("pnpm", ["--filter", "@livepeer/studio", "build"], { cwd: here, stdio: "inherit", env: { ...process.env, MOCK_ONLY: "1" }, shell: process.platform === "win32" });
  rmSync(to, { recursive: true, force: true });
  const built = path.join(studio, ".next/standalone");
  cpSync(path.join(built, "apps/studio"), to, { recursive: true, filter: (from) => from !== path.join(built, "apps/studio/node_modules") });
  cpSync(path.join(studio, ".next/static"), path.join(to, ".next/static"), { recursive: true });
  cpSync(path.join(studio, "public"), path.join(to, "public"), { recursive: true });
  // pnpm keeps packages behind links, which don't survive being put in an app. Studio needs few, so they are laid out flat.
  const shared = path.join(built, "node_modules/.pnpm/node_modules");
  for (const name of readdirSync(shared).flatMap((entry) => (entry.startsWith("@") ? readdirSync(path.join(shared, entry)).map((inner) => `${entry}/${inner}`) : [entry]))) {
    // For resizing pictures on a server, which Studio doesn't do, and made for one kind of computer.
    if (/^(sharp|detect-libc|semver|@img\/.*)$/.test(name)) continue;
    cpSync(path.join(shared, name), path.join(to, "node_modules", name), { recursive: true, dereference: true });
  }
}
