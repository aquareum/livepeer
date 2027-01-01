import { randomBytes } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";

/** What the computer's own keychain does for the app (Electron's `safeStorage`). */
export interface Keychain {
  isAsyncEncryptionAvailable(): Promise<boolean>;
  encryptStringAsync(text: string): Promise<Buffer>;
  decryptStringAsync(sealed: Buffer): Promise<{ result: string }>;
}

const SECRET = /^[\w-]{43}$/;

/**
 * What seals who is signed in, made once for this computer. The keychain holds the key to it, where there is one. When
 * it can't be read any more another is made, and people sign in again. Someone who doesn't let the app use their keychain
 * signs in each time they open it.
 */
export async function keptSecret(file: string, keychain: Keychain): Promise<string> {
  const sealed = await keychain.isAsyncEncryptionAvailable();
  try {
    const found = readFileSync(file);
    const secret = sealed ? (await keychain.decryptStringAsync(found)).result : found.toString("utf8");
    if (SECRET.test(secret)) return secret;
  } catch {
    // None yet, or one the keychain no longer opens.
  }
  const secret = randomBytes(32).toString("base64url");
  try {
    writeFileSync(file, sealed ? await keychain.encryptStringAsync(secret) : secret, { mode: 0o600 });
  } catch (cause) {
    console.error("[keychain]", cause);
  }
  return secret;
}

export interface Bounds {
  x?: number;
  y?: number;
  width: number;
  height: number;
}
/** Below this Studio changes to its layout for phones. */
export const SMALLEST = { width: 840, height: 560 };
const FIRST: Bounds = { width: 1280, height: 832 };

/** Where the window was left, if that is still somewhere a screen shows. */
export function keptBounds(file: string, screens: ReadonlyArray<Required<Bounds>>): Bounds {
  try {
    const { x, y, width, height } = JSON.parse(readFileSync(file, "utf8")) as Record<string, unknown>;
    if (![x, y, width, height].every(Number.isFinite)) return FIRST;
    const left = { x: x as number, y: y as number, width: Math.max(width as number, SMALLEST.width), height: Math.max(height as number, SMALLEST.height) };
    const middle = { x: left.x + left.width / 2, y: left.y + 20 };
    return screens.some((screen) => middle.x >= screen.x && middle.x <= screen.x + screen.width && middle.y >= screen.y && middle.y <= screen.y + screen.height) ? left : FIRST;
  } catch {
    return FIRST;
  }
}

export const keepBounds = (file: string, bounds: Bounds): void => writeFileSync(file, JSON.stringify(bounds));
