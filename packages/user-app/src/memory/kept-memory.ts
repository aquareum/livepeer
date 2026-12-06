/**
 * A memory as this device keeps it (`docs/memory.md`): one plain sentence about the person, with what it takes
 * to find it again. It is never sent to the instance to be stored.
 */
export interface KeptMemory {
  /** `account:id`. */
  key: string;
  /** The person and the account they're working in, as conversations on this device are kept. */
  account: string;
  id: string;
  text: string;
  /** Its keywords, as `keywordsOf` reads them. */
  tokens: string[];
  /** Its vector, packed. Null when none could be made. */
  vector: string | null;
  /** The model that made the vector. A vector is only ever compared with another from the same model. */
  model: string | null;
  /** 1 to 10, and 10 matters most. */
  importance: number;
  source: "conversation" | "written";
  conversation_id: string | null;
  /** The character that was cast when it was made, if one was. */
  character_slug: string | null;
  created_at: string;
  /** When it last went to the agent. */
  used_at: string | null;
}

/** The most memories one account keeps on a device. Past it the least important and least used go first. */
export const MAX_MEMORIES = 2000;
