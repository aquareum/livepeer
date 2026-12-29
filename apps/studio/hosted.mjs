// A Studio for any gateway in one container, for trying it at a temporary address (docs/any-gateway.md).
// It answers the health check, sends the bare address to Studio, and passes everything else on to it untouched.
import { spawn } from "node:child_process";
import { createHmac } from "node:crypto";
import { createServer, request } from "node:http";
import path from "node:path";

const { PATH, HOME, TZ, PORT = "3000", RAILWAY_PUBLIC_DOMAIN, SESSION_SECRET, STUDIO_APP_URL } = process.env;
const app = STUDIO_APP_URL ?? (RAILWAY_PUBLIC_DOMAIN ? `https://${RAILWAY_PUBLIC_DOMAIN}` : null);
if (!app) throw new Error("There is no public address yet.");
if (!SESSION_SECRET) throw new Error("Set SESSION_SECRET.");

const GATEWAY = "https://app-production-1a35bbd1.up.railway.app";
const inside = Number(PORT) + 200;
const studio = spawn(process.execPath, ["server.js"], {
  cwd: import.meta.dirname,
  stdio: "inherit",
  // Its own few settings, and nothing else this container was given.
  env: {
    NODE_ENV: "production",
    ...(PATH ? { PATH } : {}),
    ...(HOME ? { HOME } : {}),
    ...(TZ ? { TZ } : {}),
    HOSTNAME: "127.0.0.1",
    PORT: String(inside),
    ANY_GATEWAY: "1",
    APP_URL: app,
    // Tied to this address, so what one preview seals is no use to another.
    APP_SECRET: createHmac("sha256", SESSION_SECRET).update(`hosted-studio ${app}`).digest("base64url"),
    LIVEPEER_URL: GATEWAY,
    GATEWAYS: JSON.stringify([{ url: GATEWAY, price: "Test Studio", recommended: true }]),
  },
});
studio.on("exit", (code) => process.exit(code ?? 1));
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => studio.kill());

const pass = (from, to, target) => {
  const onward = request({ host: "127.0.0.1", port: inside, method: from.method, path: target, headers: from.headers }, (answer) => {
    to.writeHead(answer.statusCode ?? 502, answer.headers);
    answer.pipe(to);
  });
  onward.on("error", () => {
    if (to.headersSent) return to.destroy();
    to.writeHead(503).end();
  });
  to.on("close", () => onward.destroy());
  from.pipe(onward);
};
createServer((from, to) => {
  if (from.url === "/") return to.writeHead(307, { location: "/studio" }).end();
  pass(from, to, from.url === "/api/health" ? "/studio/signed-out" : from.url);
}).listen(Number(PORT), "0.0.0.0");
