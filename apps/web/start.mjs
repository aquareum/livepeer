// Starts the instance in the image, and Studio beside it when it is an app of its own (docs/studio-as-an-app.md).
import { spawn } from "node:child_process";
import { createHmac, randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";

const { STUDIO_APP, STUDIO_URL, SESSION_SECRET, PATH, TZ, PORT = "3000" } = process.env;
const studio = path.join(import.meta.dirname, "../studio/server.js");

// An instance given STUDIO_URL has a Studio running somewhere else already.
if (STUDIO_APP === "1" && !STUDIO_URL) {
  if (!existsSync(studio)) throw new Error(`STUDIO_APP is 1, and there is no Studio at ${studio}.`);
  const port = PORT === "3301" ? "3302" : "3301";
  // Studio is given its own few settings and nothing the instance holds: no credential, database address or config.
  const env = {
    NODE_ENV: "production",
    ...(PATH ? { PATH } : {}),
    ...(TZ ? { TZ } : {}),
    // Only this machine can reach it. The instance passes on whatever people open.
    HOSTNAME: "127.0.0.1",
    PORT: port,
    LIVEPEER_INTERNAL_URL: `http://127.0.0.1:${PORT}`,
    // The same after a restart, so people stay signed in, and no use for finding the instance's own secret.
    APP_SECRET: SESSION_SECRET ? createHmac("sha256", SESSION_SECRET).update("studio").digest("base64url") : randomBytes(32).toString("base64url"),
  };
  let running;
  let stopping = false;
  const start = () => {
    running = spawn(process.execPath, [studio], { env, stdio: "inherit" });
    running.on("exit", (code, signal) => {
      if (stopping) return;
      console.error(`Studio stopped (${signal ?? code}). Starting it again.`);
      setTimeout(start, 1000);
    });
  };
  start();
  process.on("exit", () => {
    stopping = true;
    running.kill();
  });
  process.env.STUDIO_URL = `http://127.0.0.1:${port}`;
}

await import("./server.js");
