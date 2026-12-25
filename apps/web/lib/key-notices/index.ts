import "server-only";

import { createKeyNotices, type KeyNoticeStore, type KeyNotices } from "@livepeer/api-client";

import { mockMode, sessionSecret } from "../auth/secret";
import { storeOver } from "../data/database";
import { postgresKeyNoticeStore } from "./postgres";
import { noticeSender } from "./send";

const store = storeOver(postgresKeyNoticeStore);

/** Where the addresses are kept. Null in mock-only mode, where they are the mock's and nothing is called. */
export const keyNoticeStore = (): KeyNoticeStore | null => (mockMode() ? null : store(sessionSecret()));

/** Telling a shared key's app that a generation has ended (`docs/api-keys.md`, section 13). */
export function keyNotices(): KeyNotices | null {
  const kept = keyNoticeStore();
  return kept && createKeyNotices({ store: kept, send: noticeSender() });
}
