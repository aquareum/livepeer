import "server-only";

import type { NewWork } from "@livepeer/api-client";

import { generationStore } from "../generations";
import { doorNow } from "./install";

/** What may start now. While anything waits in line, whoever asks next waits behind it and nobody is overtaken. */
export async function newWork(): Promise<NewWork> {
  const door = await doorNow();
  return door === "open" && (await generationStore()?.hasLine()) ? "holding" : door;
}
