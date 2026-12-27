"use client";

import { WebAuthnError } from "@simplewebauthn/browser";
import { Fingerprint, KeyRound, ScanFace, type LucideIcon } from "lucide-react";
import { useSyncExternalStore } from "react";

/** What a device calls checking who is holding it. */
export interface DeviceCheck {
  name: string;
  icon: LucideIcon;
}

const FACE: DeviceCheck = { name: "Face ID", icon: ScanFace };
const TOUCH: DeviceCheck = { name: "Touch ID", icon: Fingerprint };
const HELLO: DeviceCheck = { name: "Windows Hello", icon: ScanFace };
const PASSKEY: DeviceCheck = { name: "your passkey", icon: KeyRound };

/** What this device calls it. A page can't ask, so it is told from the kind of device. */
export function deviceCheck(): DeviceCheck {
  const { userAgent, maxTouchPoints } = navigator;
  if (/iPhone/.test(userAgent)) return FACE;
  // An iPad says it is a Mac, and has one or the other.
  if (/Macintosh/.test(userAgent) && !maxTouchPoints) return TOUCH;
  if (/Windows/.test(userAgent)) return HELLO;
  return PASSKEY;
}

/** The same for a passkey, from the browser it was set up in ("Safari on iPhone"): "Face ID on iPhone". */
export function checkedOn(browser: string): { title: string; icon: LucideIcon } {
  const system = / on (.+)$/.exec(browser)?.[1];
  if (system === "iPhone") return { title: "Face ID on iPhone", icon: FACE.icon };
  if (system === "macOS") return { title: "Touch ID on Mac", icon: TOUCH.icon };
  if (system === "Windows") return { title: "Windows Hello", icon: HELLO.icon };
  return { title: system ? `Passkey on ${system}` : "Passkey", icon: PASSKEY.icon };
}

/** What is set up is named so: "Face ID", or "a passkey" where the device's own word for it isn't known. */
export const setUpName = ({ name }: DeviceCheck): string => (name === PASSKEY.name ? "a passkey" : name);

/** The person closed their device's own prompt, or it gave up waiting. Nothing went wrong. */
export function dismissed(cause: unknown): boolean {
  if (cause instanceof WebAuthnError && cause.cause !== cause && dismissed(cause.cause)) return true;
  return cause instanceof Error && (cause.name === "NotAllowedError" || cause.name === "AbortError");
}

const KEY = "livepeer-passkey-offer";
/** How long "Not now" is kept. */
const NOT_NOW_MS = 7 * 86_400_000;
const SET = "set";
const watchers = new Set<() => void>();

function kept(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}
function keep(value: string) {
  try {
    window.localStorage.setItem(KEY, value);
  } catch {
    // A browser that keeps nothing is offered it again.
  }
  for (const changed of watchers) changed();
}

/** Notes that this browser has a passkey, and which when that is known. Only its id, which opens nothing. */
export const keepSetUp = (id?: string) => keep(id ? `${SET}:${id}` : SET);
export const keepNotNow = () => keep(String(Date.now()));

/** Whether this browser has a passkey here already, or was told "Not now" within the week. */
export function answeredOffer(): boolean {
  const value = kept();
  return value !== null && (value.startsWith(SET) || Date.now() - Number(value) < NOT_NOW_MS);
}

const watch = (changed: () => void) => {
  watchers.add(changed);
  window.addEventListener("storage", changed);
  return () => {
    watchers.delete(changed);
    window.removeEventListener("storage", changed);
  };
};

/** The id of the passkey this browser set up or last used. Null when it isn't known. */
export function usePasskeyHere(): string | null {
  const value = useSyncExternalStore(watch, kept, () => null);
  return value?.startsWith(`${SET}:`) ? value.slice(SET.length + 1) : null;
}
