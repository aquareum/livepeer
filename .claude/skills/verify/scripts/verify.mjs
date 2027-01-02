#!/usr/bin/env node
// Drives a running mock-only instance in a real browser: runs the main flows, then opens screens in both themes
// and at desktop and phone width, saves a picture of each, and reports what broke. Usage is in ../SKILL.md.
import { mkdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

const HELP = `verify.mjs [paths...]
  --base <url>     the running instance (default http://localhost:3100)
  --out <dir>      where pictures go (default .data/verify, which git ignores)
  --as <who>       guest, user or operator, for the paths given (default: operator under /console, else user)
  --case <id>      owner, owner-app, merchant or merchant-app: how the instance is run (dev server only)
  --only <part>    flows or screens (default both; giving paths means screens)
Exit code: 0 all passed, 1 something broke, 2 it could not run.`;

const SCREENS = [
  "/studio", "/studio/create/video", "/studio/create/image", "/studio/create/audio", "/studio/create/live",
  "/studio/characters", "/studio/library", "/studio/connect", "/studio/settings/general", "/studio/settings/privacy",
  "/studio/api", "/studio/api/playground", "/studio/api/models", "/studio/api/models/text-to-video",
  "/console", "/console/chat", "/console/jobs", "/console/reports", "/console/api", "/console/playground", "/console/costs", "/console/funding", "/console/statements", "/console/statements/2026-11", "/console/models", "/console/models/text-to-video", "/console/compute",
  "/console/settings", "/console/team", "/console/account/security", "/console/activity", "/console/alerts", "/console/alerts/settings", "/console/system",
];
const THEMES = ["dark", "light"];
const SIZES = { desktop: { width: 1280, height: 900 }, mobile: { width: 390, height: 844 } };
const AT_ONCE = 4;

/** A console message on one line. React says what didn't match on lines that start with + and -, so those are kept. */
function brief(text) {
  const [first = "", ...rest] = text.split("\n");
  const differs = rest.filter((line) => /^\s*[+-]\s/.test(line)).map((line) => line.trim());
  return [first.slice(0, 200), ...differs.slice(0, 4)].join(" ");
}

const stop = (message) => {
  console.error(message);
  process.exit(2);
};

function options() {
  try {
    return parseArgs({
      allowPositionals: true,
      options: {
        base: { type: "string", default: "http://localhost:3100" },
        out: { type: "string", default: ".data/verify" },
        as: { type: "string" },
        case: { type: "string" },
        only: { type: "string" },
        help: { type: "boolean", default: false },
      },
    });
  } catch (error) {
    return stop(`${error.message}\n\n${HELP}`);
  }
}

const { values, positionals } = options();
if (values.help) {
  console.log(HELP);
  process.exit(0);
}
const oneOf = (name, allowed) => {
  if (values[name] !== undefined && !allowed.includes(values[name])) stop(`--${name} is one of: ${allowed.join(", ")}`);
};
oneOf("as", ["guest", "user", "operator"]);
oneOf("case", ["owner", "owner-app", "merchant", "merchant-app"]);
oneOf("only", ["flows", "screens"]);
for (const path of positionals) if (!path.startsWith("/")) stop(`A path starts with "/": ${path}`);

const base = values.base.replace(/\/$/, "");
const out = resolve(values.out);

function chromium() {
  const require = createRequire(import.meta.url);
  for (const name of ["playwright", "playwright-core", "@playwright/test"]) {
    try {
      return require(name).chromium;
    } catch (error) {
      if (error.code !== "MODULE_NOT_FOUND") throw error;
    }
  }
  return stop("Playwright isn't installed here. Check the screens with the session's own browser tools instead, as SKILL.md says.");
}

/** Only an instance on sample data: a flow presses Generate, which costs money anywhere else. */
async function requireMock() {
  const health = await fetch(`${base}/api/health`).then((response) => response.json(), () => null);
  if (!health) stop(`Nothing answers at ${base}/api/health. Start the app first, as SKILL.md says.`);
  if (health.mode !== "mock-only") stop(`${base} runs in "${health.mode}" mode. This script only drives a mock-only instance.`);
}

const roleFor = (path) => values.as ?? (path === "/console" || path.startsWith("/console/") ? "operator" : "user");

async function openAs(browser, role, { theme = "dark", size = "desktop" } = {}) {
  const context = await browser.newContext({ viewport: SIZES[size], colorScheme: theme, reducedMotion: "reduce" });
  // Where the app keeps the choice someone makes in Settings (packages/ui/src/components/theme.tsx).
  await context.addInitScript((chosen) => localStorage.setItem("theme", chosen), theme);
  if (values.case) await context.addCookies([{ name: "lp_preview", value: values.case, url: base }]);
  if (role !== "guest") {
    const method = role === "operator" ? "operator" : "google";
    // Somewhere light to land: signing in is all this is for.
    await context.request.get(`${base}/auth/start?method=${method}&next=/api/health`);
  }
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (error) => problems.push(`script error: ${error.message.split("\n")[0]}`));
  page.on("console", (message) => {
    if (message.type() === "error") problems.push(`console error: ${brief(message.text())}`);
  });
  page.on("response", (response) => {
    if (response.status() >= 500) problems.push(`${response.status()} from ${new URL(response.url()).pathname}`);
  });
  return { context, page, problems };
}

/**
 * Long enough for loading states to resolve on mocked data, and for React to take over the page. A picture taken
 * before that hides the caret in inputs, which React then reports as markup that doesn't match.
 */
const settle = (page) => page.waitForTimeout(1200);

async function screen(browser, { path, theme, size }) {
  const { context, page, problems } = await openAs(browser, roleFor(path), { theme, size });
  try {
    const response = await page.goto(base + path, { waitUntil: "load", timeout: 60_000 });
    if (!response?.ok()) problems.push(`answered ${response?.status()}`);
    await page.locator("main").first().waitFor({ timeout: 15_000 });
    await settle(page);
    const landed = new URL(page.url()).pathname;
    if (landed !== path) problems.push(`sent to ${landed}`);
    const shown = await page.evaluate(() => ({
      theme: document.documentElement.dataset.theme,
      over: Math.max(...[document.documentElement, ...document.querySelectorAll("main")].map((box) => box.scrollWidth - box.clientWidth)),
    }));
    if (shown.theme !== theme) problems.push(`shown in ${shown.theme ?? "no"} theme`);
    if (shown.over > 0) problems.push(`${shown.over}px wider than the screen`);
  } catch (error) {
    problems.push(error.message.split("\n")[0]);
  }
  const file = join(out, `${path.slice(1).replaceAll("/", "-") || "root"}-${size}-${theme}.png`);
  await page.screenshot({ path: file, animations: "disabled" }).catch((error) => problems.push(`no picture: ${error.message.split("\n")[0]}`));
  await context.close();
  return { name: `${path} ${size} ${theme}`, problems };
}

const FLOWS = [
  {
    name: "the console's chat answers beside Jobs, then prices a video and makes it on a yes",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/jobs`);
      await settle(page);
      await page.getByRole("button", { name: "Ask", exact: true }).click();
      const chat = page.getByRole("complementary", { name: "Chat" });
      await chat.getByRole("button", { name: "Why did jobs fail this week?" }).click();
      await chat.getByText(/jobs failed in the last 7 days/).waitFor({ timeout: 20_000 });
      await chat.getByRole("button", { name: "Open as a page" }).click();
      await page.waitForURL(/\/console\/chat\?chat=./, { timeout: 30_000 });
      await page.getByText(/jobs failed in the last 7 days/).waitFor();
      await page.getByRole("button", { name: "New chat" }).click();
      await page.getByRole("button", { name: "Make a video of a sailboat at golden hour" }).click();
      await page.getByRole("button", { name: /^Make it/ }).click({ timeout: 20_000 });
      await page.getByText("Saved to your Library").waitFor({ timeout: 45_000 });
    },
  },
  {
    name: "the console's chat switches a model off and on, each on a yes",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/chat`);
      await settle(page);
      const say = async (words) => {
        await page.getByRole("textbox", { name: "Message" }).fill(words);
        await page.keyboard.press("Enter");
      };
      await say("Switch off Image to video");
      await page.getByRole("button", { name: "Switch off", exact: true }).click({ timeout: 20_000 });
      await page.getByText("Switched off Image to video").waitFor({ timeout: 20_000 });
      await say("Switch it back on");
      await page.getByRole("button", { name: "Switch on", exact: true }).waitFor({ timeout: 20_000 });
      await say("yes");
      await page.getByText("Switched on Image to video").waitFor({ timeout: 20_000 });
    },
  },
  {
    name: "the console's chat says what went wrong on the server, and shows the lines",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/chat`);
      await settle(page);
      await page.getByRole("textbox", { name: "Message" }).fill("What went wrong?");
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: /The engine couldn’t read the list of GPU operators/ }).click({ timeout: 20_000 });
      await page.getByText("discovery refresh failed").first().waitFor();
    },
  },
  {
    name: "an owner restarts the engine from the console's chat, once they say yes",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/chat`);
      await settle(page);
      await page.getByRole("textbox", { name: "Message" }).fill("Restart the engine");
      await page.keyboard.press("Enter");
      await page.getByText("No videos are being made right now.").waitFor({ timeout: 20_000 });
      await page.getByRole("button", { name: "Restart", exact: true }).click();
      await page.getByText("Restarted the engine").waitFor({ timeout: 20_000 });
    },
  },
  {
    name: "an owner installs an update from the console's chat, and System says it is in",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/chat`);
      await settle(page);
      await page.getByRole("textbox", { name: "Message" }).fill("Is there an update?");
      await page.keyboard.press("Enter");
      // On sample data it takes 18 seconds and installs nothing.
      await page.getByRole("button", { name: "Update", exact: true }).click({ timeout: 20_000 });
      await page.getByRole("dialog", { name: "2 videos and pictures are being made" }).getByRole("button", { name: "Update and keep them" }).click({ timeout: 10_000 });
      await page.getByText("Videos being made carry on").first().waitFor({ timeout: 15_000 });
      await page.getByText(/^Updated to \d+\.\d+\.\d+/).waitFor({ timeout: 20_000 });
      await page.goto(`${base}/console/system`);
      await page.getByText("This is the newest version.").waitFor({ timeout: 10_000 });
    },
  },
  {
    name: "pressing a column's name on Costs sorts by it, and pressing again turns it round",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/costs`);
      await settle(page);
      const heading = page.getByRole("columnheader", { name: "Jobs" });
      const jobs = async () => (await page.getByRole("table").locator("tbody tr td:nth-child(2)").allInnerTexts()).map((text) => Number(text.replaceAll(",", "")));
      for (const [order, way] of [["descending", -1], ["ascending", 1]]) {
        await heading.getByRole("button").click();
        await page.locator(`th[aria-sort="${order}"]`, { hasText: "Jobs" }).waitFor({ timeout: 5_000 });
        const shown = await jobs();
        if (shown.join() !== [...shown].sort((a, b) => way * (a - b)).join()) throw new Error(`Jobs ${order} reads ${shown.join(", ")}`);
      }
    },
  },
  {
    name: "chat answers a message",
    role: "user",
    async run(page) {
      await page.goto(`${base}/studio`);
      await page.getByRole("textbox", { name: "Describe what you want to make" }).fill("A slow push along a harbour at first light");
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await page.waitForURL(/\/studio\/chat\/./, { timeout: 30_000 });
      await page.getByRole("button", { name: "Stop" }).waitFor({ state: "hidden", timeout: 45_000 });
    },
  },
  {
    name: "files dropped on the chat are added to it, words written meanwhile stay, and a file it can't take is refused",
    role: "user",
    async run(page) {
      await page.goto(`${base}/studio`);
      const words = page.getByRole("textbox", { name: "Describe what you want to make" });
      await words.waitFor();
      await settle(page);
      const picture = readFileSync("apps/web/public/samples/fox.webp").toString("base64");
      const drag = (names) =>
        page.evaluate(([bytes, files]) => {
          const dataTransfer = new DataTransfer();
          for (const [name, type] of files) dataTransfer.items.add(new File([Uint8Array.from(atob(bytes), (letter) => letter.charCodeAt(0))], name, { type }));
          for (const event of ["dragover", "drop"]) document.querySelector("main").dispatchEvent(new DragEvent(event, { bubbles: true, cancelable: true, dataTransfer }));
        }, [picture, names]);
      await drag([["first.webp", "image/webp"], ["notes.pdf", "application/pdf"], ["second.webp", "image/webp"]]);
      await words.pressSequentially("Make the fox run");
      await page.getByText("“notes.pdf” can’t be added.").waitFor();
      await page.getByRole("button", { name: /^Remove (first|second)/ }).nth(1).waitFor();
      await page.getByText("Uploading…", { exact: true }).waitFor({ state: "hidden", timeout: 20_000 });
      const added = await page.getByRole("button", { name: /^Remove (first|second)/ }).evaluateAll((all) => all.map((one) => one.getAttribute("aria-label")));
      if (!/first/.test(added[0]) || !/second/.test(added[1])) throw new Error(`added as ${added.join(", ")}`);
      if ((await words.inputValue()) !== "Make the fox run") throw new Error(`the words became "${await words.inputValue()}"`);
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await page.waitForURL(/\/studio\/chat\//, { timeout: 45_000 });
    },
  },
  {
    name: "a starting point opens its conversation before the instance has answered",
    role: "user",
    async run(page) {
      await page.goto(`${base}/studio`);
      await settle(page);
      let answer = () => {};
      const held = new Promise((done) => (answer = done));
      await page.route("**/studio", async (route) => {
        if (route.request().method() === "POST") await held;
        await route.continue();
      });
      await page.getByRole("button", { name: "Make a video" }).click();
      await page.getByText("Reading your idea").waitFor({ timeout: 5_000 });
      answer();
      await page.waitForURL(/\/studio\/chat\/./, { timeout: 30_000 });
      const id = new URL(page.url()).pathname;
      await page.getByRole("navigation").locator(`a[href="${id}"]`).first().waitFor();
    },
  },
  {
    name: "Create's tabs open without asking the server, and go back",
    role: "user",
    async run(page) {
      await page.goto(`${base}/studio/create/video?prompt=A%20red%20kite`);
      await settle(page);
      const asked = [];
      page.on("request", (request) => {
        if (request.headers().rsc && !request.headers()["next-router-prefetch"]) asked.push(new URL(request.url()).pathname);
      });
      const chosen = (name) => page.getByRole("radio", { name, exact: true, checked: true }).waitFor({ timeout: 5_000 });
      for (const name of ["Image", "Audio", "Live", "Video"]) {
        await page.getByRole("radio", { name, exact: true }).click();
        await chosen(name);
        await page.waitForURL(`${base}/studio/create/${name.toLowerCase()}`);
      }
      if (asked.length > 0) throw new Error(`a tab asked the server for ${asked.join(", ")}`);
      const words = await page.getByRole("textbox", { name: "Prompt" }).inputValue();
      if (words) throw new Error("the words someone came with came back after another tab was opened");
      await page.goBack();
      await chosen("Live");
    },
  },
  {
    name: "the menu opens each page's outline before the page has been read",
    role: "user",
    async run(page) {
      await page.goto(`${base}/studio/connect`);
      await settle(page);
      for (const [name, path] of [["Create", "/studio/create/video"], ["Characters", "/studio/characters"], ["Library", "/studio/library"], ["Chat", "/studio"]]) {
        const outline = page.getByRole("status", { name: `${name} is loading` });
        await Promise.all([outline.waitFor({ timeout: 15_000 }), page.getByRole("navigation").getByRole("link", { name: new RegExp(`^${name}`) }).first().click()]);
        await outline.waitFor({ state: "detached", timeout: 30_000 });
        await page.waitForURL(`${base}${path}`);
      }
    },
  },
  {
    name: "a page opened again is there without being read again, and no older than it was left",
    role: "user",
    async run(page) {
      const menu = (name) => page.getByRole("navigation").getByRole("link", { name: new RegExp(`^${name}`) }).first();
      const shots = page.locator("main [data-item]");
      await page.goto(`${base}/studio`);
      await settle(page);
      await page.getByRole("textbox").first().fill("Say hello");
      await page.keyboard.press("Enter");
      await page.waitForURL(/\/studio\/chat\//, { timeout: 30_000 });
      const chat = new URL(page.url()).pathname;
      await settle(page);
      await page.getByRole("textbox").first().fill("Say goodbye");
      await page.keyboard.press("Enter");
      await page.locator("main").getByText("Say goodbye", { exact: true }).waitFor();
      await menu("Library").click();
      await shots.first().waitFor({ timeout: 30_000 });
      await settle(page);
      const gone = await shots.first().getAttribute("data-item");
      await shots.first().click();
      await page.getByRole("button", { name: "More" }).click();
      await page.getByRole("button", { name: "Delete", exact: true }).click();
      await page.getByRole("group", { name: "Delete" }).getByRole("button", { name: "Delete", exact: true }).click();
      await page.locator(`main [data-item="${gone}"]`).waitFor({ state: "detached" });
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      const read = [];
      page.on("request", (request) => {
        if (request.method() === "GET" && request.headers().rsc && !request.headers()["next-router-prefetch"]) read.push(new URL(request.url()).pathname);
      });
      await page.locator(`a[href="${chat}"]`).first().click();
      for (const words of ["Say hello", "Say goodbye"]) await page.locator("main").getByText(words, { exact: true }).waitFor();
      await menu("Library").click();
      await shots.first().waitFor();
      if (await page.locator(`main [data-item="${gone}"]`).count()) throw new Error("Library shows something that was deleted");
      if (read.length > 0) throw new Error(`Read again: ${read.join(", ")}`);
    },
  },
  {
    name: "Create makes a video, and says so on another page",
    role: "user",
    async run(page) {
      await page.goto(`${base}/studio/create/video`);
      await page.getByRole("textbox", { name: "Prompt" }).fill("A slow push along a harbour at first light");
      await page.getByRole("button", { name: /^Generate/ }).click();
      await page.getByText("Making it", { exact: true }).waitFor({ timeout: 45_000 });
      await page.getByRole("navigation").getByRole("link", { name: /^Characters/ }).click();
      await page.waitForURL(/\/studio\/characters/);
      await page.getByRole("link", { name: "Your shot is ready" }).click({ timeout: 45_000 });
      await page.getByText("In your library", { exact: true }).waitFor();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      // Its light is wider than a tablet's page, which must not scroll sideways for it.
      await page.setViewportSize({ width: 834, height: 700 });
      await page.mouse.move(600, 650);
      await page.mouse.wheel(300, 0);
      await page.waitForTimeout(300);
      const aside = await page.locator("main").evaluate((main) => main.scrollLeft);
      if (aside > 0) throw new Error(`Create scrolls ${aside}px sideways at a tablet's width`);
      await page.getByRole("button", { name: "Reuse settings" }).click();
      await page.getByRole("button", { name: /^Generate/ }).waitFor();
    },
  },
  {
    name: "Create prices a change to a video by its length, and refuses one the model can't take",
    // Not the user's account: another flow deletes the newest thing in that library, which would be this one's video.
    role: "operator",
    async run(page) {
      await page.goto(`${base}/studio/create/video`);
      // Another flow's shot may be on the surface already, since they share an account.
      const again = page.getByRole("button", { name: "New shot" });
      await page.getByText("Edit", { exact: true }).or(again).first().waitFor();
      if (await again.isVisible()) await again.click();
      await page.getByText("Edit", { exact: true }).first().click();
      await page.getByRole("button", { name: "Restyle it" }).waitFor();
      await page.getByRole("button", { name: /^Add video/ }).waitFor();
      const file = page.locator('input[type="file"][accept^="video"]');
      // A file that says nothing of its length can't be priced.
      await file.setInputFiles({ name: "clip.webm", mimeType: "video/webm", buffer: Buffer.from("not measured") });
      await page.getByText("Use an MP4 or MOV file.").waitFor({ timeout: 45_000 });
      if (await page.getByRole("button", { name: /^Generate/ }).isEnabled()) throw new Error("Generate is on for a video that can't be priced");
      await page.getByRole("button", { name: "Remove video" }).click();
      await file.setInputFiles("apps/web/public/samples/fox.mp4");
      await page.getByRole("button", { name: /^Video: fox/ }).waitFor({ timeout: 45_000 });
      await page.getByRole("button", { name: "Replace the main person" }).click();
      await page.getByText("Add a photo of the new person to generate.").waitFor();
      await page.getByRole("button", { name: "Replace two people" }).click();
      await page.getByRole("button", { name: /^Add 2nd person/ }).waitFor();
      await page.getByRole("button", { name: "Change only the face" }).click();
      await page.getByRole("button", { name: /^Add 2nd person/ }).waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Restyle it" }).click();
      await page.keyboard.type("a watercolour");
      await page.getByRole("button", { name: /^Generate.*\d/ }).click({ timeout: 20_000 });
      await page.getByText("In your library", { exact: true }).waitFor({ timeout: 45_000 });
    },
  },
  {
    name: "Create changes a picture, and shows it beside the one before",
    role: "user",
    async run(page) {
      await page.goto(`${base}/studio/create/image`);
      await page.getByRole("textbox", { name: "Prompt" }).fill("A harbour at first light");
      await page.getByRole("button", { name: /^Generate/ }).click();
      await page.getByText("In your library", { exact: true }).waitFor({ timeout: 45_000 });
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      await page.getByRole("button", { name: "Change it" }).click();
      await page.getByRole("button", { name: "Let it snow" }).click();
      await page.getByRole("button", { name: /^Make the change/ }).click();
      const line = page.getByRole("slider", { name: "Before and after" });
      await line.waitFor({ timeout: 45_000 });
      await line.press("End");
      if ((await line.getAttribute("aria-valuetext")) !== "All before") throw new Error("the line between before and after doesn't move");
      await page.getByRole("button", { name: "The first version" }).click();
      await line.waitFor({ state: "detached" });
    },
  },
  {
    name: "a character is put in a scene",
    role: "user",
    async run(page) {
      await page.goto(`${base}/studio/characters/juno-live`);
      await page.getByRole("link", { name: "Put Juno in a scene" }).click();
      await page.waitForURL(/\/studio\/create\/video\?cast=/);
      await page.getByRole("img", { name: "Juno" }).waitFor();
      await page.getByRole("textbox", { name: "Prompt" }).fill("The ring light flickers on");
      await page.getByRole("button", { name: /^Generate/ }).click();
      await page.getByText("In your library", { exact: true }).waitFor({ timeout: 45_000 });
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
    },
  },
  {
    name: "the Playground makes a video, and Jobs says so on another page",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/playground`);
      const jobs = page.getByRole("navigation").getByRole("link", { name: /^Jobs/ });
      // Once its price is on it.
      const run = page.getByRole("button", { name: /^Run .*\d/ });
      await run.click();
      await page.getByText(/^(Your first video|Finished)$/).waitFor({ timeout: 45_000 });
      await page.getByRole("button", { name: "Get the code" }).click();
      await page.getByLabel("Code", { exact: true }).filter({ hasText: "/api/v1/generations" }).waitFor();
      await page.getByRole("button", { name: "Close the code" }).click();
      await run.click();
      await jobs.filter({ hasText: "a job is running" }).waitFor();
      await jobs.click();
      await page.waitForURL(/\/console\/jobs/);
      await page.getByRole("navigation").getByRole("link", { name: /^Costs/ }).click();
      await jobs.filter({ hasText: "a job finished" }).waitFor({ timeout: 45_000 });
    },
  },
  {
    name: "on a phone every page of the console is behind Menu",
    role: "operator",
    size: "mobile",
    async run(page) {
      await page.goto(`${base}/console`);
      await settle(page);
      const pages = page.getByRole("navigation").getByRole("link");
      const menu = page.getByRole("button", { name: /^Menu/ });
      const close = page.getByRole("button", { name: "Close", exact: true });
      const near = await pages.count();
      await menu.click();
      await close.waitFor();
      if ((await pages.count()) <= near) throw new Error("Menu lists no more pages than the bar");
      await pages.filter({ hasText: /^System/ }).click();
      await page.waitForURL(/\/console\/system$/);
      await close.waitFor({ state: "detached" });
      // The list fades out for a moment after, with a Jobs of its own in it.
      await settle(page);
      // Pulled up it opens, and pulled down it closes, without opening the page under the finger.
      const pull = async (by) => {
        const box = await pages.filter({ hasText: /^Jobs/ }).boundingBox();
        await page.mouse.move(box.x + 20, box.y + 20);
        await page.mouse.down();
        await page.mouse.move(box.x + 20, box.y + 20 + by, { steps: 8 });
        await page.mouse.up();
      };
      await pull(-60);
      await close.waitFor();
      await settle(page);
      await pull(120);
      await close.waitFor({ state: "detached" });
      await menu.click();
      await close.waitFor();
      await page.keyboard.press("Escape");
      await close.waitFor({ state: "detached" });
      // The list has faded out, so only the bar's own Jobs is left.
      await settle(page);
      if (new URL(page.url()).pathname !== "/console/system") throw new Error("a pull opened a page");
      await pages.filter({ hasText: /^Jobs/ }).click();
      await page.waitForURL(/\/console\/jobs$/);
    },
  },
  {
    name: "Home says it runs on this computer, gives the commands to move it, and stays quiet once closed",
    role: "operator",
    async run(page) {
      if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) return;
      await page.goto(`${base}/console`);
      const notice = page.getByRole("region", { name: "Where this runs" });
      await notice.getByRole("button", { name: "Move to a server" }).click();
      const sheet = page.getByRole("dialog", { name: "Move to a server" });
      await sheet.getByRole("textbox", { name: "Your domain" }).fill("https://video.acme.test/console");
      await sheet.getByText("scp move.livepeer root@video.acme.test:/root/").waitFor();
      await sheet.getByRole("button", { name: "Close" }).click();
      await notice.getByRole("button", { name: "Close this notice" }).click();
      await notice.waitFor({ state: "detached" });
      await page.reload();
      await page.getByRole("heading", { name: "Latest jobs" }).waitFor();
      if (await notice.count()) throw new Error("the notice came back");
    },
  },
  {
    name: "the API address is copied from the bar of API and Playground",
    role: "operator",
    async run(page) {
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
      for (const path of ["/console/api", "/console/playground"]) {
        await page.goto(`${base}${path}`);
        await page.evaluate(() => navigator.clipboard.writeText(""));
        // The address itself is pressed, not only its button.
        const pill = page.locator("main header [data-wide]");
        await pill.click({ position: { x: 20, y: 10 } });
        await pill.getByRole("button", { name: "Copied" }).waitFor();
        const copied = await page.evaluate(() => navigator.clipboard.readText());
        if (copied !== `${base}/api/v1`) throw new Error(`copied "${copied}"`);
      }
    },
  },
  {
    name: "a new key is copied once, then it is on the list",
    role: "operator",
    async run(page) {
      const name = `Verify ${Date.now()}`;
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
      await page.goto(`${base}/console/api`);
      await page.getByRole("button", { name: "New key" }).click();
      const surface = page.getByRole("group", { name: "New key" });
      await surface.getByRole("textbox", { name: "Name" }).fill(name);
      await surface.getByRole("button", { name: "Make key" }).click();
      await surface.getByRole("button", { name: "Copy key" }).click();
      await surface.getByText("Your key is ready.").waitFor();
      const secret = await page.evaluate(() => navigator.clipboard.readText());
      if (!secret.startsWith("lpi_")) throw new Error("The key wasn't copied");
      if ((await page.content()).includes(secret)) throw new Error("The key is still on the page after it was hidden");
      await surface.getByRole("button", { name: "Done" }).click();
      await page.getByRole("cell").filter({ hasText: name }).first().waitFor();
    },
  },
  {
    name: "someone makes a key in Studio, and revokes it",
    role: "user",
    async run(page) {
      const name = `Studio ${Date.now()}`;
      await page.goto(`${base}/developers`);
      await page.waitForURL(`${base}/studio/api`);
      await page.getByRole("button", { name: "New key" }).click();
      const surface = page.getByRole("group", { name: "New key" });
      await surface.getByRole("textbox", { name: "Name" }).fill(name);
      await surface.getByRole("button", { name: "Make key" }).click();
      await surface.getByRole("button", { name: "Copy key" }).waitFor();
      // Flows run side by side and share one clipboard, so it is closed without copying, which it asks about once.
      await surface.getByRole("button", { name: "Close" }).click();
      await surface.getByText("Not copied yet.").waitFor();
      await surface.getByRole("button", { name: "Close" }).click();
      const row = page.getByRole("row").filter({ hasText: name });
      await row.getByRole("button", { name: `More for ${name}` }).click();
      await page.getByRole("button", { name: "Revoke", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: /^Revoke/ }).click();
      await row.getByText("Revoked").waitFor();
    },
  },
  {
    name: "someone runs a model in Studio's playground, and sees what it made",
    role: "user",
    async run(page) {
      // The address it had before it was Studio's.
      await page.goto(`${base}/developers/playground?model=text-to-image`);
      await page.waitForURL(`${base}/studio/api/playground?model=text-to-image`);
      await settle(page);
      await page.getByRole("button", { name: /^Run/ }).click();
      await page.getByRole("main").locator("img, video").first().waitFor({ timeout: 60_000 });
      await page.getByRole("link", { name: "Models", exact: true }).click();
      await page.waitForURL(`${base}/studio/api/models`);
    },
  },
  {
    name: "a key is held to a date and a model, edited, and replaced in its place",
    role: "operator",
    async run(page) {
      const name = `Bounds ${Date.now()}`;
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"], { origin: base });
      await page.goto(`${base}/console/api`);
      await page.getByRole("button", { name: "New key" }).click();
      const surface = page.getByRole("group", { name: "New key" });
      await surface.getByRole("textbox", { name: "Name" }).fill(name);
      await surface.getByRole("button", { name: /^When it ends/ }).click();
      await page.getByRole("button", { name: /^In 7 days/ }).click();
      await surface.getByRole("combobox", { name: /^Find a model/ }).click();
      // The first is every model.
      const chosen = (await page.getByRole("option").nth(2).innerText()).split("\n")[0].trim();
      await page.getByRole("option").nth(1).click();
      await page.getByRole("option").nth(2).click();
      await page.keyboard.press("Escape");
      await surface.getByRole("button", { name: "Make key" }).click();
      await surface.getByRole("button", { name: "Copy key" }).click();
      const first = await page.evaluate(() => navigator.clipboard.readText());
      await surface.getByRole("button", { name: "Done" }).click();
      const row = page.getByRole("row").filter({ hasText: name });
      const access = row.getByRole("cell").nth(2);
      await access.getByText(/^(until |\d days left)/).waitFor();

      await row.getByRole("button", { name: `More for ${name}` }).click();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const sheet = page.getByRole("dialog", { name: `Edit “${name}”` });
      await sheet.getByText(chosen).waitFor();
      await sheet.getByRole("textbox", { name: "Add to its budget" }).fill("5");
      // Notices are a step inside, and what was typed waits for the way back.
      await sheet.getByRole("button", { name: /^Notices/ }).click();
      await page.getByRole("dialog", { name: "Notices" }).getByRole("button", { name: "Back" }).click();
      await sheet.getByRole("button", { name: /^When it ends/ }).click();
      await page.getByRole("button", { name: "No end date" }).last().click();
      await sheet.getByRole("button", { name: "Save and add $5.00" }).click();
      await sheet.waitFor({ state: "detached" });
      await row.getByRole("cell").nth(1).getByText("of $55.00").waitFor();
      await access.getByText(/^(until |\d days left)/).waitFor({ state: "detached" });

      await row.getByRole("button", { name: `More for ${name}` }).click();
      await page.getByRole("button", { name: "Replace", exact: true }).click();
      const again = page.getByRole("group", { name: "Replace key" });
      await again.locator("label").filter({ hasText: "In 24 hours" }).click();
      await again.getByRole("button", { name: "Replace key" }).click();
      await again.getByRole("button", { name: "Copy key" }).click();
      const second = await page.evaluate(() => navigator.clipboard.readText());
      if (!second.startsWith("lpi_") || second === first) throw new Error("the key has no new secret");
      await again.getByRole("button", { name: "Done" }).click();
      await row.getByText(/^Old key stops /).waitFor();
    },
  },
  {
    name: "rules for everyone's keys hold a key that is there, and are taken away again",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/api`);
      const row = page.locator("tr").filter({ hasText: "Edit suite" });
      const sheet = page.getByRole("dialog", { name: "Rules for personal keys" });
      const set = async (month, days) => {
        await page.getByRole("button", { name: "Rules", exact: true }).click();
        await sheet.getByRole("spinbutton").fill(month);
        await sheet.getByRole("button", { name: /^Longest a key can last/ }).click();
        await page.getByRole("button", { name: days, exact: true }).click();
        await sheet.getByRole("button", { name: "Save" }).click();
        await sheet.waitFor({ state: "detached" });
      };
      await set("2000", "90 days");
      await page.getByText("It can spend up to 2,000 credits a month and last 90 days.").waitFor();
      await row.getByText(/ of 2,000 this month/).first().waitFor({ state: "attached" });
      await row.getByText(/^until /).first().waitFor({ state: "attached" });
      // A daily limit someone adds is their own. The month's is still the rule's, and goes with it.
      await row.getByRole("button", { name: "More for Edit suite" }).click();
      await page.getByRole("button", { name: "Edit", exact: true }).click();
      const edit = page.getByRole("dialog", { name: "Edit “Edit suite”" });
      await edit.getByRole("button", { name: "Add a daily limit" }).click();
      await edit.getByRole("spinbutton").nth(1).fill("300");
      await edit.getByRole("button", { name: "Save" }).click();
      await edit.waitFor({ state: "detached" });
      await row.getByText(/ of 300 today/).first().waitFor({ state: "attached" });
      await set("", "Any length");
      await row.getByText(/ of 2,000 this month/).first().waitFor({ state: "detached" });
    },
  },
  {
    name: "the record of changes is narrowed by its menus, and the address keeps it",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/activity`);
      await page.getByRole("combobox", { name: /^Kinds of change/ }).click();
      for (const kind of ["Money", "Keys"]) await page.getByRole("option", { name: kind, exact: true }).click();
      await page.waitForURL(`${base}/console/activity?kind=money&kind=keys`);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: /^Changes made/ }).click();
      await page.getByRole("button", { name: "Custom range" }).click();
      await page.getByLabel("From", { exact: true }).fill("2026-01-01");
      await page.getByRole("button", { name: "Show", exact: true }).click();
      await page.waitForURL(`${base}/console/activity?kind=money&kind=keys&from=2026-01-01`);
      await page.getByRole("button", { name: "Changes made: From Jan 1" }).waitFor();
    },
  },
  {
    name: "jobs are narrowed by their menus and added to, and the address keeps it",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/jobs`);
      const details = page.getByRole("button", { name: /^Details for job/ });
      const first = await details.count();
      await page.getByRole("button", { name: "Show more" }).click();
      await page.waitForURL(`${base}/console/jobs?show=100`);
      await details.nth(first).waitFor();
      // One press opens all of it, down to the id.
      await details.first().click();
      await page.getByRole("button", { name: "Copy job id" }).waitFor();
      await page.getByRole("combobox", { name: /^Status/ }).click();
      await page.getByRole("option", { name: "Failed", exact: true }).click();
      await page.waitForURL(`${base}/console/jobs?status=failed`);
      await page.keyboard.press("Escape");
      await page.getByRole("button", { name: /^Asked for/ }).click();
      await page.getByRole("button", { name: "Last 7 days" }).click();
      await page.waitForURL(`${base}/console/jobs?status=failed&when=week`);
      await page.getByRole("row").filter({ hasText: "succeeded" }).first().waitFor({ state: "detached" });
      await page.getByRole("searchbox", { name: "Search jobs" }).fill("nothing is called this");
      await page.getByRole("button", { name: "Show all jobs" }).click();
      await page.waitForURL(`${base}/console/jobs`);
    },
  },
  {
    name: "an owner invites someone to the team, and someone with no role",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/team`);
      const waiting = page.getByRole("list", { name: "People" }).getByRole("button", { name: /Waiting for them/ });
      const before = await waiting.count();
      const card = page.getByRole("group", { name: "Invitation" });
      const invite = page.getByRole("button", { name: "Invite", exact: true });
      await invite.click();
      await card.locator("label").filter({ hasText: /^Viewer/ }).click();
      await card.getByRole("button", { name: "Make link" }).click();
      await card.getByText("/join/operator/").waitFor();
      // Closing without copying says what it costs, once.
      await card.getByRole("button", { name: "Close" }).click();
      await card.getByText("Not copied yet.").waitFor();
      await card.getByRole("button", { name: "Close" }).click();
      await card.waitFor({ state: "detached" });
      if ((await waiting.count()) !== before + 1) throw new Error("the invitation isn't on the list");
      await waiting.last().click();
      await page.getByRole("button", { name: "Revoke", exact: true }).click();
      await page.getByRole("dialog").waitFor({ state: "detached" });
      const none = card.locator("label").filter({ hasText: /^None/ });
      await invite.click();
      if ((await none.count()) === 0) return;
      const name = `Verify ${Date.now()}`;
      await none.click();
      const named = card.getByRole("textbox", { name: "Name" });
      // Where the company has a workspace, a link to it needs no name: they give their own when they join.
      const byName = (await named.count()) > 0;
      if (byName) await named.fill(name);
      await card.getByRole("button", { name: "Make link" }).click();
      // The card forgot what happened to the link before it.
      await card.getByRole("button", { name: "Copy link" }).waitFor();
      await card.getByRole("button", { name: "Close" }).click();
      await card.getByRole("button", { name: "Close" }).click();
      if (byName) return page.getByRole("cell").filter({ hasText: name }).first().waitFor();
      await waiting.last().click();
      await page.getByRole("button", { name: "Revoke", exact: true }).click();
      await page.getByRole("dialog").waitFor({ state: "detached" });
    },
  },
  {
    name: "a reported picture is reviewed and deleted",
    role: "user",
    async run(page) {
      const words = `Reported by verify ${Date.now()}`;
      // Its own picture, so it can run again without using up the sample library.
      await page.goto(`${base}/studio/create/image`);
      await page.getByRole("textbox", { name: "Prompt" }).fill("A paper boat on a still pond");
      await page.getByRole("button", { name: /^Generate/ }).click();
      const flag = page.getByRole("button", { name: "Report this picture" });
      await flag.waitFor({ state: "attached", timeout: 45_000 });
      await flag.click();
      await page.getByRole("radio", { name: "Something else" }).click();
      await page.getByRole("textbox", { name: "Anything to add" }).fill(words);
      await page.getByRole("button", { name: "Send report" }).click();
      await page.getByRole("button", { name: "Done" }).click();

      const console_ = await openAs(page.context().browser(), "operator");
      await console_.page.goto(`${base}/console/reports`);
      await settle(console_.page);
      const row = console_.page.getByRole("row", { name: words });
      await row.getByRole("button", { name: "Review" }).click();
      await console_.page.getByText("Made from", { exact: true }).waitFor();
      await console_.page.getByRole("button", { name: "Delete it" }).click();
      await console_.page.getByRole("button", { name: "Delete it" }).click();
      // The page behind an open sheet is hidden from roles, so the sheet closes first and then the row has to be gone.
      await console_.page.getByRole("dialog").waitFor({ state: "detached", timeout: 15_000 });
      if (await row.count()) throw new Error("the report is still open after its picture was deleted");
      await page.goto(`${base}/studio/library`);
      await settle(page);
      if (await page.getByText("A paper boat on a still pond").count()) throw new Error("the deleted picture is still in the library");
      await console_.context.close();
    },
  },
  {
    name: "something from the library is opened, gone on from and put back",
    role: "user",
    async run(page) {
      await page.goto(`${base}/studio/library`);
      await settle(page);
      await page.getByRole("button", { name: /Night run, tracking shot/ }).click();
      const room = page.getByRole("dialog", { name: "Night run, tracking shot" });
      await room.getByRole("button", { name: "Open in Create" }).waitFor();
      await page.keyboard.press("ArrowRight");
      await page.getByRole("dialog", { name: "Orchard from above" }).waitFor();
      await page.getByRole("button", { name: "More" }).click();
      await page.getByRole("button", { name: "Delete" }).click();
      await page.getByRole("button", { name: "Keep it" }).click();
      await page.keyboard.press("Escape");
      await page.getByRole("dialog").waitFor({ state: "detached" });
      await page.getByRole("button", { name: /Orchard from above/ }).waitFor();
    },
  },
  {
    name: "something is shared with a workspace, and taken back",
    role: "operator",
    async run(page) {
      await page.context().addCookies([{ name: "lp_preview", value: "merchant-app", url: base }]);
      await page.goto(`${base}/studio/library`);
      const tile = page.getByRole("button", { name: /Tide pool, macro/ });
      const part = (name) => page.getByRole("group", { name: "Who can see it" }).getByRole("button", { name });
      const press = async (name, then) => {
        await tile.click();
        await page.getByRole("button", { name, exact: true }).click();
        await page.getByRole("button", { name: then, exact: true }).waitFor();
        await page.keyboard.press("Escape");
        await page.getByRole("dialog").waitFor({ state: "detached" });
      };
      await settle(page);
      // It is in one part or the other, and the page goes where it went.
      await press("Share", "Stop sharing");
      await tile.waitFor();
      await part("Private").click();
      await tile.waitFor({ state: "detached" });
      await part("Shared").click();
      await press("Stop sharing", "Share");
      await tile.waitFor();
      await part("Shared").click();
      await tile.waitFor({ state: "detached" });
    },
  },
  {
    name: "a reply is copied and reported, then read and closed",
    role: "user",
    async run(page) {
      const words = `Reply reported by verify ${Date.now()}`;
      const asked = "A slow push along a quiet canal";
      await page.goto(`${base}/studio`);
      await page.getByRole("textbox", { name: "Describe what you want to make" }).fill(asked);
      await page.getByRole("button", { name: "Send", exact: true }).click();
      await page.waitForURL(/\/studio\/chat\/./, { timeout: 30_000 });
      const flag = page.getByRole("button", { name: "Report this reply" });
      await flag.waitFor({ state: "attached", timeout: 45_000 });
      await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
      await page.getByRole("button", { name: "Copy this reply" }).click();
      await page.getByRole("button", { name: "Copied" }).waitFor();
      const copied = await page.evaluate(() => navigator.clipboard.readText());
      if (!copied || !(await page.getByText(copied, { exact: true }).count())) throw new Error("what was copied isn't the reply");
      await flag.click();
      await page.getByRole("radio", { name: "Something else" }).click();
      await page.getByRole("textbox", { name: "Anything to add" }).fill(words);
      await page.getByRole("button", { name: "Send report" }).click();
      await page.getByRole("button", { name: "Done" }).click();

      const console_ = await openAs(page.context().browser(), "operator");
      await console_.page.goto(`${base}/console/reports`);
      await settle(console_.page);
      const row = console_.page.getByRole("row", { name: words });
      await row.getByRole("button", { name: "Review" }).click();
      await console_.page.getByLabel("The reported reply").waitFor();
      await console_.page.getByText(asked, { exact: true }).waitFor();
      await console_.page.getByRole("button", { name: "Close the report" }).click();
      await console_.page.getByRole("dialog").waitFor({ state: "detached", timeout: 15_000 });
      if (await row.count()) throw new Error("the report is still open after it was closed");
      await console_.context.close();
    },
  },
  {
    name: "a model is found, opened to its sizes and switched off with all of them",
    role: "operator",
    async run(page) {
      const model = "storyboard/fal-pixverse-ref2v";
      const offer = page.getByRole("switch", { name: `Offer ${model}` });
      // The switch moves at once, so what it shows doesn't say that the change was saved.
      const flip = async () => {
        const saved = page.waitForResponse((response) => response.request().method() === "POST" && response.url().includes("/console/models"));
        await offer.click();
        await (await saved).finished();
      };
      await page.goto(`${base}/console/models`);
      await settle(page);
      await page.getByRole("searchbox", { name: "Search models" }).fill("pixverse-ref2v");
      await page.getByRole("button", { name: /^Pixverse.*3 sizes/ }).click();
      await page.getByRole("link", { name: "720p, 5 seconds" }).waitFor();
      await flip();
      await page.getByRole("cell", { name: "Off", exact: true }).nth(2).waitFor();
      await page.waitForLoadState("networkidle");
      await page.goto(`${base}/studio/api/models`);
      await settle(page);
      await page.getByRole("searchbox", { name: "Search models" }).fill("pixverse-ref2v");
      await page.getByText("Nothing matches").waitFor();
      await page.goto(`${base}/console/models`);
      await settle(page);
      await page.getByRole("radio", { name: "Off", exact: true }).click();
      await flip();
      await offer.waitFor({ state: "detached" });
      await page.waitForLoadState("networkidle");
      // Both changes are in the console's record, the latest first. Other flows' changes can be among them.
      await page.goto(`${base}/console/activity`);
      await settle(page);
      for (const [row, said] of [[0, "switched on"], [1, "switched off"]]) {
        const line = await page.getByRole("main").getByRole("listitem").filter({ hasText: /switched (on|off) Pixverse references to video/ }).nth(row).innerText();
        if (!line.includes(said)) throw new Error(`Activity says "${line.replace(/\s+/g, " ")}" where the model was ${said}`);
      }
    },
  },
  {
    name: "an agent added to the team can look, post what it found, and cancel only a stuck job",
    role: "operator",
    async run(page) {
      const name = `Watch ${Date.now()}`;
      await page.goto(`${base}/console/team`);
      await page.getByRole("button", { name: "Add an agent" }).click();
      await page.getByLabel("Name").fill(name);
      await page.getByRole("button", { name: "Add agent" }).click();
      const key = await page.getByText(/^aqt_/).textContent();
      await page.getByRole("button", { name: "Done" }).click();
      const ends = new Intl.DateTimeFormat("en", { year: "numeric", month: "short", day: "numeric" }).format(Date.now() + 90 * 86_400_000);
      await page.getByRole("list", { name: "Agents" }).getByRole("button", { name }).click();
      await page.getByRole("dialog", { name }).getByText(ends).waitFor();
      await page.keyboard.press("Escape");
      /** Chooses, as an owner, what it may do about one kind of change. */
      const choose = async (kind, choice) => {
        await page.goto(`${base}/console/team`);
        await page.getByRole("list", { name: "Agents" }).getByRole("button", { name }).click();
        await page.getByRole("button", { name: "Choose what it can do" }).click();
        await page.getByRole("combobox", { name: kind }).click();
        await page.getByRole("option", { name: choice, exact: true }).click();
        await page.getByRole("button", { name: "Save" }).click();
        await page.getByRole("dialog", { name: `What ${name} can do` }).waitFor({ state: "detached" });
      };
      await choose("Cancel stuck jobs", "On its own, 5 a day");
      await page.getByRole("list", { name: "Agents" }).getByRole("listitem").filter({ hasText: name }).getByText("On its own: jobs").waitFor();
      const ask = (path, options = {}) => fetch(`${base}/api/v1/operator/${path}`, { ...options, headers: { Authorization: `Bearer ${key}` } }).then(({ status }) => status);
      if ((await ask("status")) !== 200) throw new Error("its key didn't open the status");
      if ((await ask("users")) !== 403) throw new Error("its key opened the list of people");
      const jobs = await fetch(`${base}/api/v1/operator/jobs?status=failed`, { headers: { Authorization: `Bearer ${key}` } }).then((answer) => answer.json());
      let job = null;
      // One left by a run that stopped halfway may still have a job.
      for (const each of jobs) if (!job && (await ask(`job-claims/${each.id}`, { method: "POST" })) === 200) job = each;
      if (!job) throw new Error("it couldn't take a job to look into");
      const [waiting] = await fetch(`${base}/api/v1/operator/jobs?status=queued`, { headers: { Authorization: `Bearer ${key}` } }).then((answer) => answer.json());
      if (waiting && (await ask(`jobs/${waiting.id}/cancel`, { method: "POST" })) !== 409) throw new Error("it could cancel a job that hadn't waited long");
      await page.goto(`${base}/console/jobs?status=failed`);
      await page.getByRole("button", { name: `Details for job ${job.id}` }).click();
      await page.getByText(`${name} is looking into this.`).waitFor();
      const title = `${name} saw costs stop syncing`;
      const finding = { method: "POST", body: JSON.stringify({ title, detail: "Since 14:10. The last cost sync failed." }) };
      if ((await ask("findings", finding)) !== 200) throw new Error("its key couldn't post what it found");
      if ((await ask("findings", finding)) !== 409) throw new Error("it could post the same thing twice");
      // The bell is on every page, not only Home.
      await page.goto(`${base}/console/jobs`);
      const bell = page.getByRole("button", { name: /^Alerts/ }).filter({ visible: true });
      const list = page.getByRole("dialog", { name: "Alerts" });
      await bell.click();
      await list.getByRole("button", { name: title, exact: false }).first().click();
      await page.getByRole("dialog", { name: title }).getByRole("button", { name: "Mark as done" }).click();
      await page.getByRole("dialog", { name: title }).waitFor({ state: "detached" });
      await bell.click();
      await list.getByRole("link", { name: /^See all/ }).waitFor();
      if (await list.getByText(title).count()) throw new Error("what it found was still open after it was marked done");
      await list.getByRole("link", { name: /^See all/ }).click();
      await page.waitForURL(/\/console\/alerts$/);
      await page.getByRole("link", { name: "Done", exact: true }).click();
      await page.getByRole("button", { name: title }).waitFor();
      // A model an agent wants switched is switched once that is approved, and not before. Then back, as it was.
      const model = "text-to-image";
      const enabled = async () => (await (await fetch(`${base}/api/v1/operator/capabilities`, { headers: { Authorization: `Bearer ${key}` } })).json()).find(({ app }) => app === model).enabled;
      const changes = [["switch_model_off", "Switch off Text to image?", false, "Switch off"], ["switch_model_on", "Switch on Text to image?", true, "Switch on"]];
      for (const [change, words, after, press] of (await enabled()) ? changes : changes.reverse()) {
        const proposal = { method: "POST", body: JSON.stringify({ title: `${name} asks for ${change}`, detail: "14 of its last 20 jobs failed.", change, target: model }) };
        if ((await ask("findings", proposal)) !== 200) throw new Error(`its key couldn't propose ${change}`);
        if ((await enabled()) === after) throw new Error(`${change} was made before anyone approved it`);
        await page.goto(`${base}/console/alerts`);
        await page.getByRole("button", { name: `${name} wants to` }).click();
        await page.getByRole("dialog", { name: words }).getByRole("button", { name: press }).click();
        await page.getByRole("dialog", { name: words }).waitFor({ state: "detached" });
        // A change to a model applies everywhere within 10 seconds.
        for (let tries = 0; (await enabled()) !== after; tries += 1) {
          if (tries === 12) throw new Error(`${change} wasn't made once it was approved`);
          await page.waitForTimeout(1000);
        }
      }
      // Let switch models itself, it makes the change without asking.
      await choose("Switch models", "On its own, 1 a day");
      const post = async (change) => (await fetch(`${base}/api/v1/operator/findings`, { method: "POST", headers: { Authorization: `Bearer ${key}` }, body: JSON.stringify({ title: `${name} makes ${change}`, detail: "14 of its last 20 jobs failed.", change, target: other }) })).json();
      const other = "live-avatar";
      const isOn = (await (await fetch(`${base}/api/v1/operator/capabilities`, { headers: { Authorization: `Bearer ${key}` } })).json()).find(({ app }) => app === other).enabled;
      const made = await post(isOn ? "switch_model_off" : "switch_model_on");
      if (made.proposal?.decision !== "made") throw new Error("it didn't make the change it was let make itself");
      await page.goto(`${base}/console/alerts?show=done`);
      await page.getByRole("button", { name: `${name} switched ${isOn ? "off" : "on"}` }).waitFor();
      await choose("Switch models", "Never");
      await choose("Cancel stuck jobs", "Asks first");
      await page.getByRole("list", { name: "Agents" }).getByRole("listitem").filter({ hasText: name }).getByText("On its own").waitFor({ state: "detached" });
      if ((await post(isOn ? "switch_model_on" : "switch_model_off")).error?.code !== "change_not_allowed") throw new Error("it could propose what an owner ruled out");
      if (waiting && (await ask(`jobs/${waiting.id}/cancel`, { method: "POST" })) !== 403) throw new Error("it could still ask to cancel a job once it was told to ask first");
      await page.getByRole("list", { name: "Agents" }).getByRole("button", { name }).click();
      await page.getByRole("button", { name: "Pause" }).click();
      await page.getByRole("list", { name: "Agents" }).getByRole("listitem").filter({ hasText: name }).getByText("paused").waitFor();
      if ((await ask("status")) !== 403) throw new Error("its key worked while it was paused");
      await page.getByRole("list", { name: "Agents" }).getByRole("button", { name }).click();
      await page.getByRole("button", { name: "Remove from the team" }).click();
      await page.getByRole("button", { name: "Remove", exact: true }).click();
      // While it is open the list behind it is hidden, which would pass for the agent being gone.
      await page.getByRole("dialog").waitFor({ state: "detached" });
      await page.getByRole("list", { name: "Agents" }).getByRole("listitem").filter({ hasText: name }).waitFor({ state: "detached" });
      if ((await ask("status")) !== 401) throw new Error("its key worked after it was removed");
    },
  },
  {
    name: "an owner adds two destinations for the team's alerts, chooses what one is told of and removes them",
    role: "operator",
    async run(page) {
      const names = ["Verify ops", "Verify money"];
      const row = (name) => page.getByRole("button", { name: new RegExp(`^${name}`) });
      const remove = async (name) => {
        await row(name).click();
        await page.getByRole("dialog", { name }).getByRole("button", { name: "Remove" }).click();
        await page.getByRole("dialog", { name: `Remove ${name}?` }).getByRole("button", { name: "Remove" }).click();
        await row(name).waitFor({ state: "detached" });
      };
      await page.goto(`${base}/console/alerts/settings`);
      const add = page.getByRole("button", { name: "Add destination" });
      await add.waitFor();
      // Any left by a run that stopped halfway.
      for (const name of names) if (await row(name).count()) await remove(name);
      for (const [index, name] of names.entries()) {
        await add.click();
        await page.getByRole("radio", { name: "Discord" }).click();
        await page.getByLabel("Name").fill(name);
        if (index === 0) {
          await page.getByLabel("Address").fill("https://example.com/not-discord");
          await page.getByRole("button", { name: "Add and send a test" }).click();
          await page.getByRole("alert").filter({ hasText: "isn't an address Discord gives" }).waitFor();
        }
        await page.getByLabel("Address").fill(`https://discord.com/api/webhooks/${index}/a-secret`);
        await page.getByRole("button", { name: "Add and send a test" }).click();
        await page.getByText(`Added, and a test was sent to ${name}.`).waitFor();
        if (index === 0) {
          await page.getByRole("switch", { name: "Jobs are failing" }).click();
          await page.getByRole("switch", { name: "Jobs are failing", disabled: false, checked: false }).waitFor();
        }
        await page.keyboard.press("Escape");
      }
      await page.reload();
      await row(names[0]).filter({ hasText: /\d of \d alerts/ }).waitFor();
      await row(names[1]).filter({ hasText: "All alerts" }).waitFor();
      if ((await page.content()).includes("a-secret")) throw new Error("the page holds the whole address");
      for (const name of names) await remove(name);
    },
  },
  {
    name: "an operator buys ETH with a pretend payment, takes it back, and starts payments again",
    role: "operator",
    async run(page) {
      await page.goto(`${base}/console/funding`);
      const again = page.getByRole("button", { name: "Start payments again" });
      const manage = page.getByRole("button", { name: "Manage" });
      await again.or(manage).waitFor();
      // Left as it was by a run that stopped halfway.
      if (await again.isVisible()) {
        await page.waitForLoadState("networkidle");
        await again.click();
      }
      await page.getByRole("button", { name: "Add ETH" }).click();
      await page.getByRole("button", { name: "Buy with Apple Pay" }).click();
      await page.getByLabel("Email").fill("jo@example.com");
      await page.getByLabel("US cell phone").fill("(415) 555-0132");
      await page.getByRole("button", { name: "Continue" }).click();
      const code = (from) => page.getByLabel(`Code from your ${from}`);
      await code("email").fill("000000");
      await page.getByText("That isn’t the code").waitFor();
      await code("email").fill("123456");
      await code("texts").fill("123456");
      await page.getByText("$52.84").waitFor();
      await page.getByRole("button", { name: "Pay with Apple Pay" }).click();
      await page.getByText("Your ETH was added").waitFor({ timeout: 20_000 });
      await page.getByRole("button", { name: "Done" }).click();
      await manage.click();
      await page.getByRole("button", { name: "Take your ETH back" }).click();
      await page.getByRole("button", { name: "Stop jobs and take it back" }).click();
      await page.getByText("Jobs stopped").first().waitFor();
      await again.click();
      await manage.waitFor();
    },
  },
  {
    name: "an operator downloads the jobs they narrowed the list to, then what the team spent",
    role: "operator",
    async run(page, problems) {
      const file = async (press) => {
        const [saved] = await Promise.all([page.waitForEvent("download", { timeout: 60_000 }), press.click()]);
        return { name: saved.suggestedFilename(), lines: readFileSync(await saved.path(), "utf8").trimEnd().split("\r\n") };
      };
      await page.goto(`${base}/console/jobs?status=failed`);
      await settle(page);
      const jobs = await file(page.getByRole("button", { name: "Download these jobs as a spreadsheet" }));
      if (!/^jobs-[\d-]+\.csv$/.test(jobs.name) || jobs.lines.length < 2) throw new Error(`${jobs.name} has ${jobs.lines.length} lines`);
      if (jobs.lines.slice(1).some((line) => line.includes(",Succeeded,"))) throw new Error("the file has jobs the list leaves out");
      await page.goto(`${base}/console/costs?by=team&range=month`);
      await settle(page);
      const costs = await file(page.getByRole("button", { name: "Download costs by team as a spreadsheet" }));
      if (!costs.name.startsWith("costs-by-team-") || costs.lines.length < 2) throw new Error(`${costs.name} has ${costs.lines.length} lines`);
      await page.route("**/console/costs/download*", (route) => route.abort());
      await page.getByRole("button", { name: /^Download/ }).click();
      await page.getByText("nothing was saved").waitFor();
      // The browser logs the read this flow cuts off.
      problems.splice(0, problems.length, ...problems.filter((problem) => !problem.includes("ERR_FAILED")));
    },
  },
  {
    name: "a guest is asked to sign in for the console",
    role: "guest",
    async run(page) {
      await page.goto(`${base}/console`);
      await page.waitForURL(/\/sign-in\?/, { timeout: 15_000 });
    },
  },
  {
    name: "a user can't see a console page that needs a role",
    role: "user",
    async run(page, problems) {
      const response = await page.goto(`${base}/console/team`);
      if (response?.status() !== 404) throw new Error(`answered ${response?.status()}, not 404`);
      // The browser logs the 404 this flow is asking for.
      problems.splice(0, problems.length, ...problems.filter((problem) => !problem.includes("404")));
    },
  },
];

async function flow(browser, { name, role, size, run }) {
  const { context, page, problems } = await openAs(browser, role, { size });
  await run(page, problems).catch((error) => problems.push(error.message.split("\n")[0]));
  await settle(page);
  await page.screenshot({ path: join(out, `flow-${name.toLowerCase().replaceAll(/[^a-z0-9]+/g, "-")}.png`) }).catch(() => undefined);
  await context.close();
  return { name: `flow: ${name}`, problems };
}

async function inTurn(jobs) {
  const results = [];
  const waiting = [...jobs];
  await Promise.all(Array.from({ length: AT_ONCE }, async () => {
    for (let job = waiting.shift(); job; job = waiting.shift()) {
      const result = await job();
      results.push(result);
      console.log(`${result.problems.length ? "FAIL" : "ok  "} ${result.name}${[...new Set(result.problems)].map((problem) => `\n       ${problem}`).join("")}`);
    }
  }));
  return results;
}

await requireMock();
mkdirSync(out, { recursive: true });
const browser = await chromium().launch();
const parts = positionals.length ? ["screens"] : values.only ? [values.only] : ["flows", "screens"];
const paths = positionals.length ? positionals : SCREENS;
const jobs = [
  ...(parts.includes("flows") ? FLOWS.map((entry) => () => flow(browser, entry)) : []),
  ...(parts.includes("screens") ? paths.flatMap((path) => THEMES.flatMap((theme) => Object.keys(SIZES).map((size) => () => screen(browser, { path, theme, size })))) : []),
];
const results = await inTurn(jobs);
await browser.close();
const failed = results.filter((result) => result.problems.length).length;
console.log(`\n${results.length - failed} of ${results.length} passed. Pictures: ${out}`);
process.exit(failed ? 1 : 0);
