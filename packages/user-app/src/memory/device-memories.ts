import type { KeptMemory } from "./kept-memory";

/**
 * Memories kept on this device, in the browser's IndexedDB, beside the conversations it keeps. Each account on a
 * shared browser has its own. `progress` remembers how far into each conversation memories have been written
 * from, so the same replies are never read twice.
 */
const DATABASE = "livepeer-memory";
const MEMORIES = "memories";
const PROGRESS = "progress";

interface Progress {
  key: string;
  account: string;
  /** How many of the agent's finished replies memories have been written from. */
  replies: number;
}

function openAt(version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = version === undefined ? indexedDB.open(DATABASE) : indexedDB.open(DATABASE, version);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(MEMORIES)) db.createObjectStore(MEMORIES, { keyPath: "key" }).createIndex("account", "account");
      if (!db.objectStoreNames.contains(PROGRESS)) db.createObjectStore(PROGRESS, { keyPath: "key" }).createIndex("account", "account");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openAt();
  if (db.objectStoreNames.contains(MEMORIES) && db.objectStoreNames.contains(PROGRESS)) return db;
  // A database that exists without its tables, such as one something else opened first, is given them.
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
  /** Deletes every memory this account has here, and how far each conversation was read. */
  clear(account: string): Promise<void>;
  /** How many of a conversation's replies memories have been written from. */
  repliesRead(account: string, conversationId: string): Promise<number>;
  markRead(account: string, conversationId: string, replies: number): Promise<void>;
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
    await within([MEMORIES, PROGRESS], "readwrite", (transaction) => {
      for (const name of [MEMORIES, PROGRESS]) {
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
};
