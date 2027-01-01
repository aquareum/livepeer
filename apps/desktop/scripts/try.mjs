#!/usr/bin/env node
// Opens the built app and goes through it as a person would: uses its own gateway and console, then connects to another, signs in with a browser, comes back,
// quits and opens it again. A packaged app can't be driven that far, since it takes no orders from outside: with --app it is only
// opened, to see that everything it needs is inside it. Needs a screen (or xvfb-run), Playwright, and an instance started with MOCK_ONLY=1.
import { execFileSync, spawn } from "node:child_process";
import { once } from "node:events";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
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

async function openPackaged() {
  const profile = mkdtempSync(path.join(tmpdir(), "livepeer-studio-"));
  const { ELECTRON_RUN_AS_NODE: _, NODE_OPTIONS: __, ...env } = process.env;
  // Not made yet, as the first time it is opened.
  const program = spawn(values.app, [`--user-data-dir=${path.join(profile, "first")}`, "--remote-debugging-port=0", ...(process.platform === "linux" ? ["--no-sandbox"] : [])], { env, stdio: ["ignore", "inherit", "pipe"] });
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
    await page.waitForURL("http://localhost:47100/studio", { timeout: 40_000 });
    await page.getByRole("button", { name: /^Account: / }).first().waitFor();
    console.log("ok  the packaged app opens in Studio, on its own gateway");
    await page.waitForTimeout(1_500);
    await page.screenshot({ path: path.join(values.out, "packaged.png") });
    if (process.platform === "darwin") execFileSync("screencapture", ["-x", path.join(values.out, "packaged-screen.png")]);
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
