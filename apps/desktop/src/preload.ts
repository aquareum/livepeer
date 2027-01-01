import { contextBridge, ipcRenderer } from "electron";

import { CHANNEL } from "./channels.ts";

/** All the page may ask of the app. Studio knows it as `DesktopBridge` (`apps/studio/lib/desktop.ts`). */
contextBridge.exposeInMainWorld("livepeerStudio", {
  onSigningIn(told: () => void) {
    const tell = () => told();
    ipcRenderer.on(CHANNEL.signingIn, tell);
    return () => void ipcRenderer.off(CHANNEL.signingIn, tell);
  },
  openAgain: () => ipcRenderer.send(CHANNEL.openAgain),
  cancel: () => ipcRenderer.send(CHANNEL.cancel),
});

// What someone made is at their gateway, which is another address, and a page can only open a file there, not save it.
window.addEventListener("click", (event) => {
  const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[download]") : null;
  if (!link || event.defaultPrevented || link.origin === window.location.origin || !/^https?:$/.test(link.protocol)) return;
  event.preventDefault();
  ipcRenderer.send(CHANNEL.save, link.href, link.download);
});
