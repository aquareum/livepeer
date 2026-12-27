import "server-only";

import { sessionSecret } from "../auth/secret";
import { browserSessions } from "../browser-sessions";
import { storeOver } from "../data/database";
import { origin } from "../origin";
import { pausedChanges } from "../operator/paused-changes";
import { passkeysOver, type Passkeys } from "./passkeys";

export type { Passkey, Passkeys } from "./passkeys";

const store = storeOver((db) => passkeysOver(db, { confirmed: (id) => browserSessions().confirm(id), change: (input) => pausedChanges().confirm(input) }));

/** The passkeys operators confirm a change with. */
export function passkeys(): Passkeys {
  return store(sessionSecret());
}

/** This instance's address, which a passkey is made for and works at. */
export async function passkeyAddress(): Promise<{ origin: string; rpId: string }> {
  const address = await origin();
  return { origin: address, rpId: new URL(address).hostname };
}
