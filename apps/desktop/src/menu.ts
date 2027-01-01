import { Menu, app, shell, type BrowserWindow, type MenuItemConstructorOptions } from "electron";

import { OWN, type Product } from "./addresses.ts";
import type { Where } from "./where.ts";

export interface MenuChoices {
  current: () => BrowserWindow | null;
  where: Where;
  /** Whether the programs for real videos are in this app, and run on this computer. */
  real: boolean;
  /** Saves a copy of the wallet. */
  saveWallet: () => void;
  use: (where: Where) => void;
  open: (product: Product) => void;
}

/** The menu bar. Every shortcut people have by habit in a browser works. Added to those: Studio and the console, and which gateway. */
export function setMenu({ current, where, real, saveWallet, use, open }: MenuChoices): void {
  const mac = process.platform === "darwin";
  const here = `On This ${mac ? "Mac" : "Computer"}`;
  const go = (where: "back" | "forward" | "home") => () => {
    const page = current()?.webContents;
    if (where === "home") void page?.loadURL(`${OWN}/studio`);
    else if (where === "back") page?.navigationHistory.goBack();
    else page?.navigationHistory.goForward();
  };
  const menu: MenuItemConstructorOptions[] = [
    ...(mac ? [{ role: "appMenu" } as const] : []),
    { role: "fileMenu" },
    { role: "editMenu" },
    {
      label: "View",
      submenu: [
        // A gateway somewhere else has its console in the browser.
        ...(where !== "elsewhere"
          ? ([
              { label: "Studio", accelerator: "CmdOrCtrl+1", click: () => open("studio") },
              { label: "Gateway console", accelerator: "CmdOrCtrl+2", click: () => open("console") },
              { type: "separator" },
            ] as const)
          : []),
        { label: "Home", accelerator: "CmdOrCtrl+Shift+H", click: go("home") },
        { label: "Back", accelerator: "CmdOrCtrl+[", click: go("back") },
        { label: "Forward", accelerator: "CmdOrCtrl+]", click: go("forward") },
        { type: "separator" },
        { role: "reload" },
        ...(app.isPackaged ? [] : [{ role: "toggleDevTools" } as const]),
        { type: "separator" },
        { role: "resetZoom" },
        { role: "zoomIn" },
        { role: "zoomOut" },
        { type: "separator" },
        { role: "togglefullscreen" },
      ],
    },
    {
      label: "Gateway",
      submenu: [
        ...(real ? [{ label: here, type: "radio", checked: where === "real", click: () => use("real") } as const] : []),
        { label: `${here} (Sample Data)`, type: "radio", checked: where === "sample", click: () => use("sample") },
        { label: "Somewhere Else", type: "radio", checked: where === "elsewhere", click: () => use("elsewhere") },
        ...(where === "real" ? ([{ type: "separator" }, { label: "Save a Copy of the Wallet…", click: saveWallet }] as const) : []),
      ],
    },
    { role: "windowMenu" },
    { role: "help", submenu: [{ label: "livepeer.org", click: () => void shell.openExternal("https://livepeer.org") }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
}
