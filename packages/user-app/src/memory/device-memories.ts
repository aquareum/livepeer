import type { KeptMemory } from "./kept-memory";

/**
 * Memories kept on this device, in the browser's IndexedDB, beside the conversations it keeps. Each account on a
 * shared browser has its own. `progress` remembers how far into each conversation memories have been written
 * from, so the same replies are never read twice. `sent` remembers which memories went with which reply, so a
 * person can see what the agent was told. The instance keeps no record of that, so this is the only one.
 */
const DATABASE = "livepeer-memory";
const MEMORIES = "memories";
const PROGRESS = "progress";
const SENT = "sent";
const STORES = [MEMORIES, PROGRESS, SENT];

interface Progress {
  key: string;
  account: string;
  /** How many of the agent's finished replies memories have been written from. */
  replies: number;
}

interface Sent {
  /** `account:conversation:message`. */
  key: string;
  account: string;
  message_id: string;
  texts: string[];
}

function openAt(version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = version === undefined ? indexedDB.open(DATABASE) : indexedDB.open(DATABASE, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      for (const name of STORES) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: "key" }).createIndex("account", "account");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openAt();
  if (STORES.every((name) => db.objectStoreNames.contains(name))) return db;
  // A database that exists without its tables, such as one an earlier version made, is given them.
  const version = db.version + 1;
  db.close();
  return openAt(version);
}

/** One transaction over the stores named, settled when it commits, so several writes land together or not at all. */
async function within<T>(stores: string[], mode: IDBTransactionMode, work: (transaction: IDBTransaction) => IDBRequest<T> | null): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  try {
    return await new Promise<T | null>((resolve, reject) => {
      const transaction = db.transaction(stores, mode);
      const request = work(transaction);
      transaction.oncomplete = () => resolve(request ? request.result : null);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

/** Where a device keeps its memories. The browser's is IndexedDB; a test may hand in its own. */
export interface DeviceMemories {
  /** This account's memories, newest first. */
  list(account: string): Promise<KeptMemory[]>;
  /** Writes and deletes in one step. */
  change(put: ReadonlyArray<KeptMemory>, remove: ReadonlyArray<string>): Promise<void>;
  /** Deletes every memory this account has here, how far each conversation was read, and what went with each reply. */
  clear(account: string): Promise<void>;
  /** How many of a conversation's replies memories have been written from. */
  repliesRead(account: string, conversationId: string): Promise<number>;
  markRead(account: string, conversationId: string, replies: number): Promise<void>;
  /** The memories that went with each of a conversation's replies, by the reply's id. */
  sentIn(account: string, conversationId: string): Promise<Record<string, string[]>>;
  markSent(account: string, conversationId: string, messageId: string, texts: ReadonlyArray<string>): Promise<void>;
}

export const browserMemories: DeviceMemories = {
  async list(account) {
    const found = (await within<KeptMemory[]>([MEMORIES], "readonly", (transaction) => transaction.objectStore(MEMORIES).index("account").getAll(account))) ?? [];
    return found.sort((a, b) => b.created_at.localeCompare(a.created_at));
  },
  async change(put, remove) {
    if (put.length === 0 && remove.length === 0) return;
    await within([MEMORIES], "readwrite", (transaction) => {
      const store = transaction.objectStore(MEMORIES);
      for (const key of remove) store.delete(key);
      for (const memory of put) store.put(memory);
      return null;
    });
  },
  async clear(account) {
    await within(STORES, "readwrite", (transaction) => {
      for (const name of STORES) {
        const store = transaction.objectStore(name);
        const keys = store.index("account").getAllKeys(account);
        keys.onsuccess = () => {
          for (const key of keys.result) store.delete(key);
        };
      }
      return null;
    });
  },
  async repliesRead(account, conversationId) {
    const found = await within<Progress | undefined>([PROGRESS], "readonly", (transaction) => transaction.objectStore(PROGRESS).get(`${account}:${conversationId}`));
    return found?.replies ?? 0;
  },
  async markRead(account, conversationId, replies) {
    const progress: Progress = { key: `${account}:${conversationId}`, account, replies };
    await within([PROGRESS], "readwrite", (transaction) => transaction.objectStore(PROGRESS).put(progress));
  },
  async sentIn(account, conversationId) {
    const from = `${account}:${conversationId}:`;
    const found = (await within<Sent[]>([SENT], "readonly", (transaction) => transaction.objectStore(SENT).getAll(IDBKeyRange.bound(from, `${from}\uffff`)))) ?? [];
    return Object.fromEntries(found.map((entry) => [entry.message_id, entry.texts]));
  },
  async markSent(account, conversationId, messageId, texts) {
    if (texts.length === 0) return;
    const sent: Sent = { key: `${account}:${conversationId}:${messageId}`, account, message_id: messageId, texts: [...texts] };
    await within([SENT], "readwrite", (transaction) => transaction.objectStore(SENT).put(sent));
  },
};
