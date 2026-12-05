import "server-only";

import { characters } from "../characters";
import { storeOver } from "../data/database";
import { moderation as build, type Moderation } from "./moderation";
import { postgresModerationStore } from "./postgres";

const store = storeOver(postgresModerationStore);

/** The instance's reports, blocks and characters taken down. Kept characters are followed by their maker's id. */
export function moderation(): Moderation {
  return build(store(), characters());
}
