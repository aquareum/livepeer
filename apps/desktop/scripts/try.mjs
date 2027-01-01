#!/usr/bin/env node
// Opens the built app and goes through it as a person would: uses its own gateway and console, on sample data and then for real with an
// empty wallet where the programs for that are in it (nothing is paid and no video is asked for), then connects to another, signs in with a browser, comes back,
// quits and opens it again. A packaged app can't be driven that far, since it takes no orders from outside: with --app it is only
// opened, to see that everything it needs is inside it. Needs a screen (or xvfb-run), Playwright, and an instance started with MOCK_ONLY=1.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const require = createRequire(import.meta.url);
const { _electron, chromium } = require("playwright");
const { values } = parseArgs({
  options: {
    gateway: { type: "string", default: "http://localhost:3100" },
    out: { type: "string", default: ".data/desktop" },
    app: { type: "string" },
  },
});
const here = path.join(import.meta.dirname, "..");
mkdirSync(values.out, { recursive: true });
/** The programs of a real gateway that are running from a folder, whichever app started them. */
const running = (folder) => execFileSync("ps", ["-A", "-o", "command"], { encoding: "utf8" }).split("\n").filter((line) => line.startsWith(path.join(folder, "network/programs")));
if (values.app) {
  await openPackaged();
  process.exit(0);
}
const { mode } = await (await fetch(`${values.gateway}/api/health`)).json();
if (mode !== "mock-only") throw new Error("This signs people in and makes things, so it only runs against an instance on sample data.");
// A development server builds a page when it is first asked for it, and reloads what is open.
for (const at of ["sign-in", "connect/approve", "auth/start?method=google&next=/", "studio"]) await fetch(`${values.gateway}/${at}`);
for (const at of ["register", "approve", "token"]) await fetch(`${values.gateway}/api/oauth/${at}`, { method: "POST" });

const passed = (what) => console.log(`ok  ${what}`);
const check = (holds, what) => {
  if (!holds) throw new Error(`Failed: ${what}`);
  passed(what);
};
const profile = mkdtempSync(path.join(tmpdir(), "livepeer-studio-"));

async function open() {
  const app = await _electron.launch({
    executablePath: require("electron"),
    args: [here, `--user-data-dir=${profile}`, // A Mac would stop and ask whether this program may use the other one's place in the keychain.
      ...({ linux: ["--no-sandbox"], darwin: ["--use-mock-keychain"] }[process.platform] ?? [])],
    env: { ...process.env, NODE_OPTIONS: "" },
  });
  app.process().stderr?.on("data", (words) => /rror/.test(String(words)) && !/dbus|gpu|vaapi/i.test(String(words)) && process.stderr.write(words));
  // The person's own browser is stood in for by another one here.
  await app.evaluate(({ shell }) => {
    globalThis.outside = [];
    shell.openExternal = async (address) => void globalThis.outside.push(address);
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(20_000);
  page.on("pageerror", (error) => console.error("page:", error.message));
  return { app, page };
}

/** Opened as the first time, and then on a real gateway, with everything that takes inside the app. */
async function openPackaged() {
  await openPackagedOn(null, "the packaged app opens in Studio, on its own gateway");
  const inside = path.resolve(path.dirname(values.app), process.platform === "darwin" ? "../Resources" : "resources");
  if (!existsSync(path.join(inside, "network/programs/built.json"))) return console.log("--  the programs that make real videos aren't in this app");
  await openPackagedOn("real", "the packaged app opens on a real gateway", () => {
    if (running(inside).length < 4) throw new Error(`Not everything it needs is running: ${running(inside).join(", ")}`);
  });
  if (running(inside).length) throw new Error(`Still running after it quit: ${running(inside).join(", ")}`);
  console.log("ok  nothing is left running when it quits");
}

async function openPackagedOn(where, what, also = () => undefined) {
  const profile = mkdtempSync(path.join(tmpdir(), "livepeer-studio-"));
  const first = path.join(profile, "first");
  if (where) {
    mkdirSync(first);
    writeFileSync(path.join(first, "gateway-used"), where);
  }
  const { ELECTRON_RUN_AS_NODE: _, NODE_OPTIONS: __, ...env } = process.env;
  // Not made yet, as the first time it is opened.
  const program = spawn(values.app, [`--user-data-dir=${first}`, "--remote-debugging-port=0", ...(process.platform === "linux" ? ["--no-sandbox"] : [])], { env, stdio: ["ignore", "inherit", "pipe"] });
  try {
    const at = await new Promise((done, fail) => {
      let said = "";
      program.stderr.on("data", (words) => {
        said += words;
        const found = /DevTools listening on (ws:\S+)/.exec(said);
        if (found) done(found[1]);
      });
      program.once("exit", () => fail(new Error(`It didn't open.\n${said}`)));
      setTimeout(() => fail(new Error(`It didn't open in time.\n${said}`)), 30_000).unref();
    });
    const inside = await chromium.connectOverCDP(at);
    const [context] = inside.contexts();
    const page = context.pages()[0] ?? (await context.waitForEvent("page"));
    await page.waitForURL("http://localhost:47100/studio", { timeout: 90_000 });
    await page.getByRole("button", { name: /^Account: / }).first().waitFor();
    also();
    console.log(`ok  ${what}`);
    await page.waitForTimeout(1_500);
    await page.screenshot({ path: path.join(values.out, `packaged${where ? `-${where}` : ""}.png`) });
    if (process.platform === "darwin") execFileSync("screencapture", ["-x", path.join(values.out, `packaged${where ? `-${where}` : ""}-screen.png`)]);
  } finally {
    program.kill();
    await once(program, "exit");
    rmSync(profile, { recursive: true, force: true });
  }
}
/** Chooses something in the menu bar. */
const press = (app, menu, label) =>
  app.evaluate(({ Menu }, [menu, label]) => void Menu.getApplicationMenu().items.find((one) => one.label === menu).submenu.items.find((one) => one.label === label).click(), [menu, label]);
const outside = (app) => app.evaluate(() => globalThis.outside);
let shots = 0;
/** On a Mac the whole window is taken, with its buttons. Elsewhere only the page is. */
const picture = async (page, name) => {
  const file = path.join(values.out, `${String((shots += 1)).padStart(2, "0")}-${name}.png`);
  await page.screenshot({ path: file });
  if (process.platform !== "darwin" || page.context().browser()) return;
  const id = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].getMediaSourceId().split(":")[1]);
  try {
    execFileSync("screencapture", ["-x", "-o", `-l${id}`, file.replace(".png", "-window.png")]);
  } catch {
    console.log("--  this Mac doesn't let the whole window be taken");
  }
};
const settled = (page) => page.waitForTimeout(1_500);

/** Its own gateway on the real network, whose new wallet is empty. */
async function tryReal() {
  const copy = path.join(profile, "wallet.txt");
  await app.evaluate(({ dialog }, copy) => {
    globalThis.asked = [];
    dialog.showMessageBox = async (...given) => (globalThis.asked.push(given.at(-1).message), { response: 0 });
    dialog.showSaveDialog = async () => ({ filePath: copy });
  }, copy);
  await press(app, "Gateway", process.platform === "darwin" ? "On This Mac" : "On This Computer");
  // It was in Studio already, so that it has left is seen first. Starting takes a Mac up to half a minute the first time.
  await page.waitForURL(/^data:/);
  await page.waitForURL("http://localhost:47100/studio", { timeout: 120_000 });
  await page.getByRole("button", { name: /^Account: / }).first().waitFor();
  passed("makes a wallet and opens on a real gateway, with nothing asked but to save a copy");
  check((await (await fetch("http://127.0.0.1:47100/api/health")).json()).mode !== "mock-only", "has left the sample data");
  await settled(page);
  check((await app.evaluate(() => globalThis.asked)).join() === "Save a copy of your wallet", "asks to save a copy of the wallet, once");
  check(/^0x[0-9a-fA-F]{40}$/m.test(readFileSync(copy, "utf8")) && (statSync(copy).mode & 0o077) === 0, "saves it where only they can read it");
  const stranger = await fetch("http://127.0.0.1:47100/auth/start?next=/studio", { redirect: "manual" });
  check(/error=test_only/.test(stranger.headers.get("location")) && !stranger.headers.has("set-cookie"), "signs in no other program on the computer");
  await picture(page, "real-studio");
  await page.goto("http://localhost:47100/studio/create/video");
  await settled(page);
  await picture(page, "real-create");
  await page.goto("http://localhost:47100/console");
  await settled(page);
  await picture(page, "real-console");
  await page.goto("http://localhost:47100/console/funding");
  await settled(page);
  await picture(page, "real-funding");
  await page.getByRole("link", { name: "Set up", exact: true }).click();
  await page.getByText("How much for jobs?").waitFor();
  await settled(page);
  await picture(page, "real-amount");
  passed("sets up payments on the console's own pages");
  check(running(path.join(here, "dist")).length >= 4, "runs the programs itself");
  await app.close();
  check(running(path.join(here, "dist")).length === 0, "leaves nothing running when it quits");
  ({ app, page } = await open());
  await app.evaluate(({ dialog }) => void (dialog.showMessageBox = async (...given) => (globalThis.outside.push(given.at(-1).message), { response: 1 })));
  await page.waitForURL("http://localhost:47100/studio", { timeout: 90_000 });
  await page.getByRole("button", { name: /^Account: / }).first().waitFor();
  check((await outside(app)).length === 0, "opens on it again, and asks nothing more");
}

const browser = await chromium.launch();
let { app, page } = await open();
try {
  // Its own gateway first, which is what someone new gets.
  await page.waitForURL("http://localhost:47100/studio", { timeout: 40_000 });
  await page.getByRole("button", { name: /^Account: / }).first().waitFor();
  passed("opens in Studio on its own gateway, with nothing asked");
  await settled(page);
  await picture(page, "own-studio");
  check((await fetch("http://127.0.0.1:47100/api/health").then((answer) => answer.json())).mode === "mock-only", "answers other programs at its own address");
  await page.getByRole("link", { name: "Library", exact: true }).first().click();
  await page.waitForURL("http://localhost:47100/studio/library");
  await page.getByRole("button", { name: /^Account: / }).first().click();
  await settled(page);
  await picture(page, "own-menu");
  await page.getByRole("link", { name: "Gateway console", exact: true }).click();
  await page.waitForURL("http://localhost:47100/console");
  await page.getByRole("link", { name: "Back to Studio" }).waitFor();
  await settled(page);
  await picture(page, "own-console");
  check((await outside(app)).length === 0, "opens the console in the same window");
  await page.goto("http://localhost:47100/console/funding");
  await settled(page);
  await picture(page, "own-funding");
  await page.getByRole("link", { name: "Back to Studio" }).click();
  await page.waitForURL("http://localhost:47100/studio/library");
  passed("goes back to where they were in Studio");
  await press(app, "View", "Gateway console");
  await page.waitForURL("http://localhost:47100/console/funding");
  await press(app, "View", "Studio");
  await page.waitForURL("http://localhost:47100/studio/library");
  passed("changes between the two from the menu bar");
  const second = app.waitForEvent("window");
  await page.getByRole("link", { name: "Characters", exact: true }).first().click({ modifiers: ["ControlOrMeta"] });
  await (await second).waitForURL("http://localhost:47100/studio/characters");
  passed("opens a second window when Command is held");
  await (await second).close();

  await app.close();
  ({ app, page } = await open());
  await page.waitForURL("http://localhost:47100/studio", { timeout: 40_000 });
  passed("opens on its own gateway the second time too");

  if (existsSync(path.join(here, "dist/network/programs/built.json"))) await tryReal();
  else console.log("--  the programs that make real videos aren't built, so that isn't tried");

  await press(app, "Gateway", "Somewhere Else");
  await page.getByRole("textbox", { name: /Gateway address/ }).waitFor({ timeout: 40_000 });
  passed("changes to a gateway somewhere else");
  await settled(page);
  await picture(page, "connect");

  const port = await app.evaluate(({ app: self }) => /127\.0\.0\.1:(\d+)/.exec(self.commandLine.getSwitchValue("host-resolver-rules"))[1]);
  check((await fetch(`http://127.0.0.1:${port}/studio/gateway`)).status === 403, "turns away other programs on the computer");

  await page.getByRole("textbox", { name: /Gateway address/ }).fill(values.gateway);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: /Continue with Google/ }).click();
  await page.getByRole("dialog", { name: "Finish in your browser" }).waitFor();
  passed("sends them to their browser, and says so");
  await settled(page);
  await picture(page, "finish-in-browser");

  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("dialog").waitFor({ state: "detached" });
  await page.getByRole("textbox", { name: /Gateway address/ }).fill(values.gateway);
  await page.getByRole("button", { name: "Connect" }).click();
  await page.getByRole("button", { name: /Continue with Google/ }).click();
  await page.getByRole("dialog", { name: "Finish in your browser" }).waitFor();
  const [stale, asked] = await outside(app);
  passed("can be cancelled and started again");

  const theirs = await (await browser.newContext({ colorScheme: "dark", viewport: { width: 1280, height: 832 } })).newPage();
  await theirs.goto(asked);
  await theirs.getByRole("heading", { name: "Sign in to Livepeer Studio?" }).waitFor();
  await picture(theirs, "browser-approve");
  const back = new URL(new URL(asked).searchParams.get("redirect_uri"));
  const forged = await fetch(`${back}?code=anything&state=${new URL(stale).searchParams.get("state")}`);
  check(forged.status === 400, "takes no answer to a sign-in that was cancelled");
  await theirs.getByRole("button", { name: "Continue" }).click();
  await theirs.getByRole("heading", { name: "Go back to Livepeer Studio" }).waitFor();
  await picture(theirs, "browser-done");

  await page.waitForURL("http://localhost:47100/studio");
  await page.getByRole("button", { name: /account/i }).first().waitFor();
  passed("is signed in, back in the app");
  await settled(page);
  await picture(page, "home");
  const pointer = (link) => link.evaluate((element) => getComputedStyle(element).cursor);
  check((await pointer(page.getByRole("link", { name: "Library", exact: true }).first())) === "default", "keeps the arrow over its own links");
  for (const [name, at] of [["create", "create/video"], ["library", "library"], ["devices", "settings/devices"]]) {
    await page.goto(`http://localhost:47100/studio/${at}`);
    await settled(page);
    await picture(page, name);
  }
  await page.goto("http://localhost:47100/studio/settings/privacy");
  check((await pointer(page.locator('a[target="_blank"]').first())) === "pointer", "shows the hand over a link to the browser");
  await page.goto("http://localhost:47100/studio/settings/devices");
  await settled(page);
  check((await page.getByText(/^Livepeer Studio on /).count()) > 0, "is listed with the places they are signed in");

  await page.getByRole("link", { name: "API", exact: true }).first().click();
  await page.waitForURL("http://localhost:47100/studio/api");
  await page.getByRole("button", { name: "New key" }).click();
  const key = page.getByRole("group", { name: "New key" });
  await key.getByRole("textbox", { name: "Name" }).fill("My storefront");
  await key.getByRole("button", { name: "Make key" }).click();
  await key.getByRole("button", { name: "Copy key" }).waitFor();
  passed("makes an API key in the app, just after signing in");
  await settled(page);
  await picture(page, "api-key");
  // What Continue does for someone who signed in longer ago.
  await page.goto("http://localhost:47100/studio/confirm?for=new").catch(() => undefined);
  await page.getByRole("dialog", { name: "Finish in your browser" }).waitFor();
  await settled(page);
  await picture(page, "confirm-in-browser");
  await theirs.goto((await outside(app)).at(-1));
  await theirs.getByRole("heading", { name: "Let Livepeer Studio make API keys?" }).waitFor();
  await picture(theirs, "browser-confirm");
  await theirs.getByRole("button", { name: "Continue" }).click();
  await theirs.getByRole("heading", { name: "Go back to Livepeer Studio" }).waitFor();
  await page.getByRole("group", { name: "New key" }).waitFor();
  await page.waitForURL("http://localhost:47100/studio/api");
  passed("confirms who it is in the browser, and comes back to the new key");

  await page.getByRole("link", { name: "Models", exact: true }).click();
  await page.waitForURL("http://localhost:47100/studio/api/models");
  await settled(page);
  await picture(page, "models");
  await page.getByRole("link", { name: "Playground", exact: true }).click();
  await page.waitForURL("http://localhost:47100/studio/api/playground");
  await settled(page);
  await picture(page, "playground");
  passed("keeps the models and the playground in its own window");

  await app.evaluate(({ session }) => {
    globalThis.saving = new Promise((done) => session.defaultSession.once("will-download", (_event, item) => done([item.getSaveDialogOptions().defaultPath, item.cancel()][0])));
  });
  await page.evaluate((address) => {
    const link = Object.assign(document.createElement("a"), { href: `${address}/api/health`, download: "harbour.mp4" });
    document.body.append(link);
    link.click();
  }, values.gateway);
  check(/harbour\.mp4$/.test(await app.evaluate(() => globalThis.saving)), "saves a file that is at the gateway, under its name");
  check(page.url().startsWith("http://localhost:47100/"), "stays where it was while saving");

  const size = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length);
  check(size === 1, "has one window");
  await app.close();
  ({ app, page } = await open());
  await page.waitForURL("http://localhost:47100/studio");
  await page.getByRole("button", { name: /account/i }).first().waitFor();
  check((await page.getByText("Connect to a gateway").count()) === 0, "is still signed in when it is opened again");
  await page.emulateMedia({ colorScheme: "light" });
  await page.evaluate(() => (document.documentElement.dataset.theme = "light"));
  await settled(page);
  await picture(page, "home-light");
} catch (cause) {
  await picture(page, "failed").catch(() => undefined);
  throw cause;
} finally {
  await app.close().catch(() => undefined);
  await browser.close();
  rmSync(profile, { recursive: true, force: true });
}
