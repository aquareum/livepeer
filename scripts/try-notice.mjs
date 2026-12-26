// Tries "tell my server when a video is done" for real, with one short video and one shared key.
// Run it in Terminal: INSTANCE=https://your-instance node try-notice.mjs
//
// It starts a small receiver on this computer and gives it a temporary public address through localhost.run
// (over ssh, nothing is installed). It spends nothing until you type "yes" to the price. The key and the signing
// secret stay in this window: they are never printed, saved or sent anywhere but to your own instance.
import { spawn } from "node:child_process";
import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { createInterface } from "node:readline";

const INSTANCE = process.env.INSTANCE;
const MOST_CREDITS = 15;
const VIDEO = {
  kind: "video",
  app: "storyboard/fal-grok-imagine-lite-t2v",
  duration_seconds: 5,
  resolution: "720p",
  aspect: "16:9",
  prompt: "A small wooden sailing boat crosses a calm bay at sunrise. Low golden light on the water, thin mist near the shore, gentle ripples behind the hull. Wide shot from the beach, camera still. Natural colour.",
};
const PATH = `/${randomUUID()}`;
const started = Date.now();
const say = (text = "") => console.log(text);
const pause = (ms) => new Promise((done) => setTimeout(done, ms));

let tunnel = null;
let server = null;
const stop = (code) => {
  tunnel?.kill();
  server?.closeAllConnections();
  server?.close();
  process.exit(code);
};
const fail = (why) => {
  say(`\nStopped: ${why}`);
  stop(1);
};
process.on("SIGINT", () => fail("you closed it."));

const input = createInterface({ input: process.stdin, output: process.stdout, terminal: process.stdin.isTTY });
input.on("SIGINT", () => fail("you closed it."));
const lines = input[Symbol.asyncIterator]();
async function ask(question, hidden = false) {
  process.stdout.write(question);
  const write = input._writeToOutput;
  if (hidden) input._writeToOutput = () => undefined;
  const { value } = await lines.next();
  input._writeToOutput = write;
  if (hidden) say();
  return (value ?? "").trim();
}

// The receiver. It answers 200 only to a notice whose signature is right.
let secret = null;
const got = [];
let heard = () => undefined;
function check(headers, body) {
  if (!secret) return "came before the signing secret was pasted";
  const [id, at, signed] = ["webhook-id", "webhook-timestamp", "webhook-signature"].map((name) => String(headers[name] ?? ""));
  if (!id || Math.abs(Date.now() / 1000 - Number(at)) > 300) return "had no id, or a time that is off";
  const right = Buffer.from(createHmac("sha256", Buffer.from(secret.slice(6), "base64")).update(`${id}.${at}.${body}`).digest("base64"));
  const matches = signed.split(" ").some((one) => {
    const given = Buffer.from(one.replace(/^v1,/, ""));
    return given.length === right.length && timingSafeEqual(given, right);
  });
  return matches ? null : "had a wrong signature";
}
server = createServer((request, response) => {
  if (request.url !== PATH) return void response.writeHead(404).end();
  if (request.method !== "POST") return void response.writeHead(200).end("here");
  let body = "";
  request.on("data", (part) => {
    body += part;
    if (body.length > 10_000) request.destroy();
  });
  request.on("end", () => {
    const wrong = check(request.headers, body);
    response.writeHead(wrong ? 401 : 200).end();
    if (wrong) return say(`  (A call ${wrong}, so it was refused.)`);
    got.push({ id: request.headers["webhook-id"], at: Date.now(), notice: JSON.parse(body) });
    heard();
  });
});

async function until(found, ms) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    const one = got.find(found);
    if (one) return one;
    await Promise.race([pause(Math.min(1000, end - Date.now())), new Promise((done) => (heard = done))]);
  }
  return null;
}

function openTunnel(port) {
  if (process.env.RECEIVER) return Promise.resolve(process.env.RECEIVER);
  return new Promise((done) => {
    // No ssh settings or keys of this computer are used, and nothing is written to them.
    tunnel = spawn("ssh", ["-F", "/dev/null", "-o", "StrictHostKeyChecking=no", "-o", "UserKnownHostsFile=/dev/null", "-o", "IdentitiesOnly=yes", "-o", "IdentityFile=/dev/null", "-o", "ServerAliveInterval=30", "-o", "ExitOnForwardFailure=yes", "-R", `80:127.0.0.1:${port}`, "nokey@localhost.run"], { stdio: ["ignore", "pipe", "pipe"] });
    let said = "";
    const read = (part) => {
      said += part;
      const address = /tunneled with tls termination,?\s*(https:\/\/[^\s]+)/.exec(said) ?? /(https:\/\/[a-z0-9-]+\.lhr\.[a-z]+)/.exec(said);
      if (address) done(address[1]);
    };
    tunnel.stdout.on("data", read);
    tunnel.stderr.on("data", read);
    tunnel.on("error", () => done(null));
    tunnel.on("exit", () => done(null));
    setTimeout(() => done(null), 30_000);
  });
}

let key = "";
async function call(method, path, body) {
  const response = await fetch(`${INSTANCE}/api/v1${path}`, { method, headers: { authorization: `Bearer ${key}`, ...(body ? { "content-type": "application/json" } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(60_000) });
  const answer = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(answer?.error?.message ?? `the instance answered ${response.status}`), { answered: response.status < 500 });
  return answer;
}

say("Opening a temporary public address for this computer…");
await new Promise((done) => server.listen(0, "127.0.0.1", done));
const base = await openTunnel(server.address().port);
if (!base) fail("no public address could be opened. Nothing was spent. Send Claude this message.");
let reachable = false;
for (let tries = 0; tries < 10 && !reachable; tries += 1) {
  reachable = await fetch(base + PATH, { signal: AbortSignal.timeout(10_000) }).then(async (response) => (await response.text()) === "here", () => false);
  if (!reachable) await pause(1500);
}
if (!reachable) fail("the public address doesn't reach this computer. Nothing was spent. Send Claude this message.");

key = await ask("\n1. Paste the shared key (it won't show), then press Return: ", true);
if (!key) fail("no key was pasted.");
const before = await call("GET", "/balance").catch((error) => fail(`the key didn't work: ${error.message}`));
say(`   The key works. Its budget is ${before.credits} credits.`);

say(`\n2. On the console's API page, press Notices next to the key, paste this address and press Save address:\n\n   ${base}${PATH}\n`);
secret = await ask("3. Copy the signing secret it shows, paste it here (it won't show), then press Return: ", true);
if (!/^whsec_[A-Za-z0-9+/]+=*$/.test(secret)) fail("that isn't a signing secret. It starts with whsec_. Run this again and save the new address.");

say('\n4. Press "Send a test" on the same page. Waiting for it…');
if (!(await until(({ notice }) => notice.type === "test", 5 * 60_000))) fail("no test arrived in 5 minutes. Nothing was spent. Tell Claude what the page says.");
say("   The test arrived, and its signature is right.");

const quote = await call("GET", `/generations/quote?${new URLSearchParams({ kind: VIDEO.kind, app: VIDEO.app, duration_seconds: "5", resolution: VIDEO.resolution })}`).catch((error) => fail(`no price: ${error.message}. Nothing was spent.`));
if (quote.credits > MOST_CREDITS) fail(`the price is now ${quote.credits} credits, more than the ${MOST_CREDITS} it was. Nothing was spent.`);
if (!quote.affordable) fail(`the video costs ${quote.credits} credits, more than the key's budget. Nothing was spent.`);
say(`\n5. One 5-second video of a sailing boat costs ${quote.approximate ? "about " : ""}${quote.credits} credits.`);
if ((await ask('   Type "yes" to make it, or anything else to stop: ')).toLowerCase() !== "yes") fail("nothing was made or spent.");

// The same reference each time, so an answer that is lost can never start a second video.
const wanted = { ...VIDEO, operation_ref: randomUUID() };
let made = null;
for (let tries = 0; !made; tries += 1) {
  try {
    made = await call("POST", "/generations", wanted);
  } catch (error) {
    if (error.answered || tries === 3) fail(`the video didn't start: ${error.message}. Look at the key's jobs before trying again. Reference: ${wanted.operation_ref}`);
    await pause(3000);
  }
}
const begun = Date.now();
say(`   Started ${made.id}. This script isn't asking how it's going, only waiting to be told…`);

const told = await until(({ notice }) => notice.data?.id === made.id, 5 * 60_000);
await pause(told ? 4000 : 0);
const end = await call("GET", `/generations/${made.id}`).catch(() => null);
const after = await call("GET", "/balance").catch(() => null);

say("\n===== Copy from here and send it to Claude =====");
say(`notice arrived: ${told ? `yes, ${Math.round((told.at - begun) / 1000)}s after the video was asked for` : "NO, not in 5 minutes"}`);
if (told) {
  say(`signature: right\ncopies received: ${got.filter(({ notice }) => notice.data?.id === made.id).length}\nid of the notice: ${told.id}\nnotice: ${JSON.stringify(told.notice)}`);
  say(`agrees with the API: ${end ? (end.state === told.notice.data.state && end.media_id === told.notice.data.media_id ? "yes" : "NO") : "couldn't ask"}`);
}
say(`video: ${end?.state ?? "unknown"}${end?.failure ? ` (${end.failure.code})` : ""} ${end?.video ? new URL(end.video, INSTANCE).href : ""}`);
say(`charged: ${end ? `${end.credits_charged} credits${end.credits_final ? "" : " (not final)"}` : "unknown"}, quoted ${quote.credits}\nbudget: ${before.credits} before, ${after?.credits ?? "?"} after\ntook: ${Math.round((Date.now() - started) / 1000)}s in all`);
say("===== to here =====\n\nThe temporary address is now closed. You can revoke the key on the API page.");
stop(told ? 0 : 1);
