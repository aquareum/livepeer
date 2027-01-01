import { Menu, app, shell, type BrowserWindow, type MenuItemConstructorOptions } from "electron";

import { OWN } from "./addresses.ts";

/** The menu bar. Every shortcut people have by habit in a browser works, and nothing else is added. */
export function setMenu(current: () => BrowserWindow | null): void {
  const mac = process.platform === "darwin";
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
    { role: "windowMenu" },
    { role: "help", submenu: [{ label: "livepeer.org", click: () => void shell.openExternal("https://livepeer.org") }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(menu));
}
