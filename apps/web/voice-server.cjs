const http = require("node:http");
const https = require("node:https");
const { spawn } = require("node:child_process");
const { randomBytes } = require("node:crypto");

// The private listener runs the standalone Next server. Only the public listener accepts upgrades.
const port = Number(process.env.PORT || 3000);
const privatePort = port === 3001 ? 3002 : 3001;
const relayKey = randomBytes(32).toString("hex");
const next = spawn(process.execPath, [require.resolve("./server.js")], {
  stdio: "inherit",
  env: { ...process.env, HOSTNAME: "127.0.0.1", PORT: String(privatePort), VOICE_RELAY_KEY: relayKey },
});
const server = http.createServer((req, res) => {
  const headers = { ...req.headers };
  delete headers["x-voice-relay-key"];
  const upstream = http.request({ hostname: "127.0.0.1", port: privatePort, path: req.url, method: req.method, headers }, reply => {
    res.writeHead(reply.statusCode, reply.headers);
    reply.pipe(res);
  });
  upstream.on("error", () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  res.on("close", () => upstream.destroy());
  req.pipe(upstream);
});
server.on("upgrade", async (req, client, head) => {
  client.on("error", () => client.destroy());
  const protocols = (req.headers["sec-websocket-protocol"] || "").split(",").map(p => p.trim());
  const ticket = protocols.find(p => p.startsWith("ticket."))?.slice(7);
  if (req.url !== "/api/voice/socket" || !protocols.includes("realtime") || !ticket || !req.headers.origin) {
    client.destroy(); return;
  }
  try {
    const authorization = await fetch("http://127.0.0.1:" + privatePort + "/api/voice", {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(10000),
      headers: { "content-type": "application/json", cookie: req.headers.cookie || "", origin: req.headers.origin, "x-voice-relay-key": relayKey },
      body: JSON.stringify({ action: "authorizeSocket", ticket }),
    });
    if (!authorization.ok) { client.end("HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n"); return; }
    const { endpoint, token, runnerProtocol } = await authorization.json();
    if (client.destroyed) return;
    const upstream = https.request(endpoint, { headers: {
      authorization: "Bearer " + token, connection: "Upgrade", upgrade: "websocket",
      "sec-websocket-version": "13", "sec-websocket-key": req.headers["sec-websocket-key"],
      "sec-websocket-protocol": "realtime, " + runnerProtocol,
    } });
    const timer = setTimeout(() => upstream.destroy(), 10000);
    upstream.on("error", () => { clearTimeout(timer); client.destroy(); });
    upstream.on("response", reply => { clearTimeout(timer); reply.resume(); client.destroy(); });
    upstream.on("upgrade", (reply, remote, extra) => {
      clearTimeout(timer);
      if (client.destroyed || reply.headers["sec-websocket-protocol"] !== "realtime") { remote.destroy(); client.destroy(); return; }
      client.write("HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: " + reply.headers["sec-websocket-accept"] + "\r\nSec-WebSocket-Protocol: realtime\r\n\r\n");
      if (extra.length) client.write(extra);
      if (head.length) remote.write(head);
      remote.on("error", () => client.destroy());
      client.on("close", () => remote.destroy());
      remote.on("close", () => client.destroy());
      client.pipe(remote).pipe(client);
    });
    upstream.end();
  } catch { client.destroy(); }
});
server.listen(port, process.env.HOSTNAME || "0.0.0.0");
for (const sig of ["SIGINT","SIGTERM"]) process.on(sig, () => { server.close(); next.kill(sig); });
next.on("exit", code => process.exit(code ?? 1));
