import "server-only";

import { followAwaited, sendNotices } from "@livepeer/api-client";

import { keptBuilderKey } from "../builder-keys";
import { env } from "../env";
import { generationStore } from "../generations";
import { instance } from "../instance";
import { media } from "../media";
import { keyNoticeStore } from "./index";
import { noticeSender } from "./send";

const report = (message: string): void => console.error(`[key-notices] ${message}`);

/**
 * One round of following what keys with an address have started, and telling their apps what has ended. With no
 * address in use it is one small read. Safe to run on several servers at once.
 */
export async function keyNoticeRound(): Promise<void> {
  const [store, notices] = [generationStore(), keyNoticeStore()];
  if (!store || !notices) return;
  const addresses = await notices.addresses();
  if (addresses.length === 0) return;
  const engineUrl = (await instance()).engine?.url ?? env("ENGINE_URL");
  await Promise.all([
    engineUrl ? followAwaited({ store, media: media(), engineUrl, keyOf: keptBuilderKey, accountIds: addresses.map((address) => address.accountId), report }) : null,
    sendNotices({ store, notices, addresses, send: noticeSender(), report }),
  ]);
}
