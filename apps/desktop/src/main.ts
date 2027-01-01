import { randomBytes } from "node:crypto";
import path from "node:path";

import { BrowserWindow, app, dialog, ipcMain, nativeTheme, safeStorage, screen, session, shell, type IpcMainEvent, type WebContents } from "electron";

import { KEY_HEADER, OWN, fileName, isOwn, isWeb, productAt, signInState, type Product } from "./addresses.ts";
import { CHANNEL } from "./channels.ts";
import { openFrontDoor } from "./front-door.ts";
import { startGateway, startPage } from "./gateway.ts";
import { SMALLEST, keepBounds, keptBounds, keptSecret } from "./kept.ts";
import { setMenu } from "./menu.ts";
import { freePort, type Server } from "./servers.ts";
import { keepWhere, keptWhere, type Where } from "./where.ts";

/** Livepeer Studio as an app: a gateway or a way to one, windows on it, and the way back from signing in (`docs/desktop.md`). */

const mac = process.platform === "darwin";
/** Made for each run, and known only to the window and the server. */
const key = randomBytes(32).toString("base64url");
// The address's own port, so other programs can use the gateway's API there. If something else has it, only this app's windows are told which is used.
const port = await freePort(Number(new URL(OWN).port));
app.commandLine.appendSwitch("host-resolver-rules", `MAP ${new URL(OWN).host} 127.0.0.1:${port}`);

let window: BrowserWindow | null = null;
let server: Server | null = null;
/** How long quitting waits for it. */
const STOP_MS = 5_000;
let quitting = false;
/** The gateway's page someone was last sent to, to open again. */
let away: string | null = null;

const front = await openFrontDoor((query) => {
  away = null;
  if (!window) openWindow();
  void window?.loadURL(`${OWN}/studio/callback${query}`);
  toFront();
});

function toFront(): void {
  if (window?.isMinimized()) window.restore();
  window?.show();
  app.focus({ steal: true });
}

/** Anything that isn't Studio opens in the person's own browser, where they are signed in to things already. */
function openOutside(address: string): void {
  if (!isWeb(address)) return;
  const state = signInState(address, front.address);
  if (state !== null) {
    away = address;
    front.expect(state);
    window?.webContents.send(CHANNEL.signingIn);
  }
  void shell.openExternal(address);
}

const kept = (name: string) => path.join(app.getPath("userData"), name);
let where: Where = keptWhere(kept("gateway-used"), kept("secret"));
// Kept at once: the secret is made in a moment, and next time would pass for one from before.
keepWhere(kept("gateway-used"), where);

/** Where each window was last in Studio and in the console, to go back to. */
const places = new WeakMap<WebContents, Partial<Record<Product, string>>>();
const placeOf = (page: WebContents | undefined, product: Product): string => (page && places.get(page)?.[product]) ?? `${OWN}/${product}`;

/** Said while the gateway starts, which takes a few seconds. */
const STARTING = `data:text/html;charset=utf-8,${encodeURIComponent(`<!doctype html><title>Livepeer Studio</title><style>:root{color-scheme:dark light}body{margin:0;height:100vh;display:grid;place-content:center;font:15px system-ui,sans-serif;background:light-dark(#f4f4f5,#0a0a0a);color:light-dark(#71717a,#a1a1aa)}</style><p role="status">Starting Livepeer Studio</p>`)}`;

function openWindow(address: string = server ? startPage(where) : STARTING): void {
  const opened = new BrowserWindow({
    ...keptBounds(kept("window.json"), screen.getAllDisplays().map(({ workArea }) => workArea)),
    minWidth: SMALLEST.width,
    minHeight: SMALLEST.height,
    show: false,
    title: "Livepeer Studio",
    backgroundColor: nativeTheme.shouldUseDarkColors ? "#0a0a0a" : "#f4f4f5",
    ...(mac ? { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 14, y: 12 } } : { autoHideMenuBar: true }),
    webPreferences: { preload: path.join(import.meta.dirname, "preload.cjs"), sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  window = opened;
  opened.on("focus", () => (window = opened));
  opened.once("ready-to-show", () => opened.show());
  opened.on("close", () => keepBounds(kept("window.json"), opened.getNormalBounds()));
  opened.once("closed", () => {
    if (window === opened) window = BrowserWindow.getAllWindows().find((one) => one !== opened) ?? null;
  });
  const page = opened.webContents;
  const note = (_event: unknown, url: string) => {
    const product = productAt(url);
    if (product) places.set(page, { ...places.get(page), [product]: url });
  };
  page.on("did-navigate", note);
  page.on("did-navigate-in-page", note);
  const keepIn = (event: { preventDefault(): void; url: string }) => {
    if (isOwn(event.url)) return;
    event.preventDefault();
    openOutside(event.url);
  };
  page.on("will-navigate", (event) => {
    keepIn(event);
    // Back to Studio goes to where they were in it.
    if (event.url !== `${OWN}/studio` || productAt(page.getURL()) !== "console") return;
    event.preventDefault();
    void page.loadURL(placeOf(page, "studio"));
  });
  page.on("will-redirect", keepIn);
  page.setWindowOpenHandler(({ url, disposition }) => {
    // Pressed with Command held, or from the link's own menu.
    if (isOwn(url) && (disposition === "background-tab" || disposition === "new-window")) openWindow(url);
    else if (isOwn(url)) void page.loadURL(url);
    else openOutside(url);
    return { action: "deny" };
  });
  void opened.loadURL(address);
}

/** What was asked by Studio's own page, and by nothing else that got into the window. */
const fromPage = (event: IpcMainEvent): boolean => event.senderFrame !== null && isOwn(event.senderFrame.url);

function setUpPages(): void {
  const { defaultSession: pages } = session;
  // A Mac checks spelling itself. Anywhere else a dictionary would be fetched from Google.
  if (!mac) {
    pages.setSpellCheckerLanguages([]);
    pages.setSpellCheckerEnabled(false);
  }
  pages.webRequest.onBeforeSendHeaders({ urls: [`${OWN}/*`] }, ({ requestHeaders }, go) => go({ requestHeaders: { ...requestHeaders, [KEY_HEADER]: key } }));
  const allowed = new Set(["media", "clipboard-sanitized-write", "fullscreen"]);
  pages.setPermissionRequestHandler((_page, permission, answer, { requestingUrl }) => answer(allowed.has(permission) && isOwn(requestingUrl)));
  pages.setPermissionCheckHandler((_page, permission, origin) => allowed.has(permission) && isOwn(origin));
  const names = new Map<string, string>();
  pages.on("will-download", (_event, item) => {
    const [asked = item.getURL()] = item.getURLChain();
    item.setSaveDialogOptions({ defaultPath: path.join(app.getPath("downloads"), names.get(asked) ?? fileName(item.getFilename())) });
    names.delete(asked);
  });
  ipcMain.on(CHANNEL.save, (event, address: unknown, name: unknown) => {
    if (!fromPage(event) || typeof address !== "string" || !isWeb(address)) return;
    if (name) names.set(address, fileName(name));
    event.sender.downloadURL(address);
  });
  ipcMain.on(CHANNEL.openAgain, (event) => {
    if (fromPage(event) && away) void shell.openExternal(away);
  });
  ipcMain.on(CHANNEL.cancel, (event) => {
    if (!fromPage(event)) return;
    away = null;
    front.forget();
  });
}

async function run(): Promise<void> {
  const { LIVEPEER_URL = "", GATEWAYS = "" } = process.env;
  server = await startGateway(where, {
    folder: app.isPackaged ? path.join(process.resourcesPath, "gateway") : path.join(import.meta.dirname, "gateway"),
    port,
    data: kept("gateway"),
    secrets: { studio: await keptSecret(kept("secret"), safeStorage), gateway: await keptSecret(kept("gateway-secret"), safeStorage) },
    elsewhere: { SIGN_IN_RETURN: front.address, DESKTOP_KEY: key, LIVEPEER_URL, GATEWAYS },
    window: mac ? "mac" : "plain",
    onEnd: () => void again(),
  });
}

let starting = false;
/** Stops what runs, and starts what should. */
async function restart(): Promise<void> {
  if (quitting || starting) return;
  starting = true;
  try {
    await server?.stop();
    await run();
  } catch (cause) {
    giveUp(cause);
  } finally {
    starting = false;
  }
}

/** A server stopped by itself. It is started once more, and the pages asked for again. */
async function again(): Promise<void> {
  await restart();
  for (const one of BrowserWindow.getAllWindows()) one.webContents.reload();
}

async function use(chosen: Where): Promise<void> {
  if (chosen === where || starting) return;
  where = chosen;
  keepWhere(kept("gateway-used"), where);
  showMenu();
  for (const other of BrowserWindow.getAllWindows()) if (other !== window) other.close();
  const page = window?.webContents;
  if (page) places.delete(page);
  void page?.loadURL(STARTING);
  await restart();
  if (window) void window.loadURL(startPage(where));
  else openWindow();
}

const showMenu = (): void =>
  setMenu({ current: () => window, where, use: (chosen) => void use(chosen), open: (product) => void window?.loadURL(placeOf(window.webContents, product)) });

function giveUp(cause: unknown): void {
  console.error(cause);
  dialog.showErrorBox("Livepeer Studio couldn’t start", "Quit it and open it again. If that doesn’t help, install it again. What you made is kept.");
  app.quit();
}

async function start(): Promise<void> {
  setUpPages();
  showMenu();
  try {
    openWindow();
    await run();
    void window?.loadURL(startPage(where));
    app.on("activate", () => window ?? openWindow());
  } catch (cause) {
    giveUp(cause);
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", () => (window ? toFront() : openWindow()));
  app.on("window-all-closed", () => {
    if (!mac) app.quit();
  });
  app.on("before-quit", () => {
    quitting = true;
    front.close();
  });
  // The gateway is given time to finish writing to its database. One that hangs doesn't keep the app open.
  app.on("will-quit", (event) => {
    if (!server) return;
    event.preventDefault();
    const stopped = server.stop();
    server = null;
    void Promise.race([stopped, new Promise((done) => setTimeout(done, STOP_MS))]).finally(() => app.quit());
  });
  // Not awaited: Electron isn't ready until this file has run to its end.
  void app.whenReady().then(start);
}
