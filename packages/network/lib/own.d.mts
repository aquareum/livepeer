import type { ChildProcess, SpawnOptions } from "node:child_process";

export interface OwnGateway {
  /** What an instance is started with to use it. */
  env: Record<string, string>;
  stop(): Promise<void>;
  /** Settles when any of the programs stopped by itself. The rest are stopped by then. */
  ended: Promise<Error>;
}

/** Called as `spawn` is, with a script for the command. What it says goes in the file at `log`. */
export type RunScript = (script: string, args: string[], options: SpawnOptions & { log: string }) => Pick<ChildProcess, "pid" | "kill" | "once">;

export function startOwn(options: {
  /** Where the wallet, keys and records are kept. */
  dir: string;
  /** Where the built programs are. */
  folder: string;
  files?: { config: string; setAside: string };
  port: number;
  /** The instance's address, for asking whether its owner wants the ETH back. */
  instance: string;
  /** What the engine calls it. */
  name: string;
  signal?: AbortSignal;
  runScript?: RunScript;
}): Promise<OwnGateway>;

export function walletCopy(dir: string): string | null;
export function cannotRun(platform?: NodeJS.Platform): string | null;
