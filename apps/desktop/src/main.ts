import { randomBytes } from "node:crypto";
import path from "node:path";

import { BrowserWindow, app, dialog, ipcMain, nativeTheme, safeStorage, screen, session, shell, type IpcMainEvent } from "electron";

import { KEY_HEADER, OWN, fileName, isOwn, isWeb, signInState } from "./addresses.ts";
import { CHANNEL } from "./channels.ts";
import { openFrontDoor } from "./front-door.ts";
import { SMALLEST, keepBounds, keptBounds, keptSecret } from "./kept.ts";
import { setMenu } from "./menu.ts";
import { freePort, startStudio, type Studio } from "./studio.ts";

/** Livepeer Studio as an app: its own server, a window on it, and the way back from signing in (`docs/desktop.md`). */

const mac = process.platform === "darwin";
/** Made for each run, and known only to the window and the server. */
const key = randomBytes(32).toString("base64url");
const port = await freePort();
// The address in the window stays the same, whichever port is free today. Only this app's windows are told.
app.commandLine.appendSwitch("host-resolver-rules", `MAP ${new URL(OWN).host} 127.0.0.1:${port}`);

let window: BrowserWindow | null = null;
let studio: Studio | null = null;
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

function openWindow(): void {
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
  opened.once("ready-to-show", () => opened.show());
  opened.on("close", () => keepBounds(kept("window.json"), opened.getNormalBounds()));
  opened.once("closed", () => {
    if (window === opened) window = null;
  });
  const page = opened.webContents;
  const keepIn = (event: { preventDefault(): void; url: string }) => {
    if (isOwn(event.url)) return;
    event.preventDefault();
    openOutside(event.url);
  };
  page.on("will-navigate", keepIn);
  page.on("will-redirect", keepIn);
  page.setWindowOpenHandler(({ url }) => {
    if (isOwn(url)) void page.loadURL(url);
    else openOutside(url);
    return { action: "deny" };
  });
  void opened.loadURL(`${OWN}/studio`);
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

async function runStudio(): Promise<void> {
  const { LIVEPEER_URL = "", GATEWAYS = "" } = process.env;
  studio = await startStudio({
    folder: app.isPackaged ? path.join(process.resourcesPath, "studio") : path.join(import.meta.dirname, "studio"),
    port,
    env: { ANY_GATEWAY: "1", APP_URL: OWN, APP_SECRET: await keptSecret(kept("secret"), safeStorage), SIGN_IN_RETURN: front.address, DESKTOP_WINDOW: mac ? "mac" : "plain", DESKTOP_KEY: key, LIVEPEER_URL, GATEWAYS },
    onEnd: () => void again(),
  });
}

/** Its server stopped by itself. It is started once more, and the page asked for again. */
async function again(): Promise<void> {
  if (quitting) return;
  try {
    await runStudio();
    window?.webContents.reload();
  } catch (cause) {
    giveUp(cause);
  }
}

function giveUp(cause: unknown): void {
  console.error(cause);
  dialog.showErrorBox("Livepeer Studio couldn’t start", "Quit it and open it again. If that doesn’t help, install it again. What you made is safe with your gateway.");
  app.quit();
}

async function start(): Promise<void> {
  setUpPages();
  setMenu(() => window);
  try {
    await runStudio();
    openWindow();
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
    studio?.stop();
  });
  // Not awaited: Electron isn't ready until this file has run to its end.
  void app.whenReady().then(start);
}
