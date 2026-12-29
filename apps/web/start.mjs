// Starts an instance: the instance's own server, and Studio, which is an app of its own (docs/studio-as-an-app.md).
//   node apps/web/start.mjs         what the image holds, already built
//   node apps/web/start.mjs dev     both from their source, as `pnpm dev` does
//   node apps/web/start.mjs start   both from `pnpm build`
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const here = import.meta.dirname;
const mode = process.argv[2] ?? "image";
const { STUDIO_URL, SESSION_SECRET, MOCK_ONLY, PATH, HOME, TZ, PORT = mode === "image" ? "3000" : "3100" } = process.env;
/** The command that starts one of the two from its source or its build. */
const next = (port, ...more) => [createRequire(path.join(here, "package.json")).resolve("next/dist/bin/next"), mode, "--port", port, ...more];

/**
 * The end of what the instance's own server and Studio write, for an owner who asks the console what went wrong
 * (docs/server-logs.md). The server runs in this process, and reads it from there. It is in memory and nowhere else.
 */
const kept = { startedAt: new Date().toISOString(), lines: [] };
let keptSize = 0;
function keep(piece, error) {
  const text = String(piece).trim().slice(0, 4096);
  if (!text) return;
  kept.lines.push({ at: new Date().toISOString(), text, error });
  keptSize += text.length;
  while (kept.lines.length > 2000 || keptSize > 1 << 20) keptSize -= kept.lines.shift().text.length;
}
/** Keeps what is written there from now on, and writes it as before. */
function keepFrom(stream, error) {
  const write = stream.write;
  stream.write = function (piece, ...rest) {
    keep(piece, error);
    return write.call(this, piece, ...rest);
  };
}
if (mode === "image") {
  globalThis.livepeerLog = kept;
  keepFrom(process.stdout, false);
  keepFrom(process.stderr, true);
}

const running = new Set();
let stopping = false;
function stop() {
  stopping = true;
  for (const child of running) child.kill();
}
/** Runs one of the two beside this process. */
function run(args, options, ended) {
  // Where the log is kept, what this one writes passes through here on its way out.
  const child = spawn(process.execPath, args, { stdio: mode === "image" ? ["inherit", "pipe", "pipe"] : "inherit", ...options });
  running.add(child);
  child.stdout?.on("data", (piece) => process.stdout.write(piece));
  child.stderr?.on("data", (piece) => process.stderr.write(piece));
  child.on("exit", (code, signal) => {
    running.delete(child);
    if (!stopping) ended(signal ?? code);
  });
}

/** Studio seals its cookies with this. It is the same after a restart, so people stay signed in, and no use for finding the instance's own secret. */
function studioSecret() {
  if (SESSION_SECRET) return createHmac("sha256", SESSION_SECRET).update("studio").digest("base64url");
  // Sample data has nothing to protect, and a random one would sign everyone out of Studio at each start.
  return mode === "dev" || MOCK_ONLY === "1" || MOCK_ONLY === "true" ? "development-only-studio-secret-not-for-production" : randomBytes(32).toString("base64url");
}

// An instance given STUDIO_URL has a Studio running somewhere else already.
if (!STUDIO_URL) {
  const port = String(Number(PORT) + 200);
  // Studio is given its own few settings and nothing the instance holds: no credential, database address or config.
  const env = {
    NODE_ENV: mode === "dev" ? "development" : "production",
    ...(PATH ? { PATH } : {}),
    ...(HOME ? { HOME } : {}),
    ...(TZ ? { TZ } : {}),
    // Only this machine can reach it. The instance passes on whatever people open.
    HOSTNAME: "127.0.0.1",
    PORT: port,
    LIVEPEER_INTERNAL_URL: `http://127.0.0.1:${PORT}`,
    APP_SECRET: studioSecret(),
  };
  const built = path.join(here, "../studio/server.js");
  if (mode === "image" && !existsSync(built)) throw new Error(`There is no Studio at ${built}.`);
  const start = () =>
    run(mode === "image" ? [built] : next(port, "--hostname", "127.0.0.1"), { env, cwd: path.join(here, "../studio") }, (why) => {
      console.error(`Studio stopped (${why}). Starting it again.`);
      setTimeout(() => stopping || start(), 1000);
    });
  start();
  process.env.STUDIO_URL = `http://127.0.0.1:${port}`;
}

process.on("exit", stop);
if (mode === "image") {
  // In this process, so whatever stops the container stops the instance as it always has.
  await import("./server.js");
} else {
  for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, stop);
  run(next(PORT), { cwd: here }, (why) => {
    process.exitCode = typeof why === "number" ? why : 1;
    stop();
  });
}
