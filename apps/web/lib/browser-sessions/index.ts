import "server-only";

import { sessionSecret } from "../auth/secret";
import { storeOver } from "../data/database";
import { postgresBrowserSessionStore } from "./postgres";
import { browserSessions as sessionsOver, type BrowserSessions } from "./sessions";

const store = storeOver(postgresBrowserSessionStore);

/** The instance's browser sessions: who is signed in on the web. */
export function browserSessions(): BrowserSessions {
  const secret = sessionSecret();
  return sessionsOver(store(secret), secret);
}
