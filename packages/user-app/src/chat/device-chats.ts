import type { Conversation, ConversationSummary, Generation } from "@livepeer/api-client/types";

/**
 * Conversations kept on this device, in the browser's IndexedDB. An instance that doesn't keep chats holds a
 * conversation only for an hour after its last message; this is where the rest of it lives. Each account on
 * a shared browser has its own: `account` is the person and the account they're working in.
 */

interface KeptChat {
  key: string;
  account: string;
  id: string;
  title: string;
  updated_at: string;
  conversation: Conversation;
  /** The finished generations it shows, so they appear without asking the instance again. */
  generations: Record<string, Generation>;
}

const DATABASE = "livepeer-chats";
const STORE = "conversations";

function openAt(version?: number): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = version === undefined ? indexedDB.open(DATABASE) : indexedDB.open(DATABASE, version);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE, { keyPath: "key" }).createIndex("account", "account");
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function open(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return null;
  const db = await openAt();
  if (db.objectStoreNames.contains(STORE)) return db;
  // A database that exists without its table, such as one something else opened first, is given it.
  const version = db.version + 1;
  db.close();
  return openAt(version);
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  const db = await open();
  if (!db) return null;
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = work(db.transaction(STORE, mode).objectStore(STORE));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

/** Keeps a conversation, with the finished generations it shows. Nothing is kept while the turn is still being decided. */
export async function keepChat(account: string, conversation: Conversation, generations: Record<string, Generation>): Promise<void> {
  const finished = Object.fromEntries(Object.entries(generations).filter(([, generation]) => generation.state === "succeeded" || generation.state === "failed"));
  const chat: KeptChat = { key: `${account}:${conversation.id}`, account, id: conversation.id, title: conversation.title, updated_at: conversation.updated_at, conversation, generations: finished };
  await run("readwrite", (store) => store.put(chat)).catch(() => null);
}

export async function readChat(account: string, id: string): Promise<{ conversation: Conversation; generations: Record<string, Generation> } | null> {
  const chat = await run<KeptChat | undefined>("readonly", (store) => store.get(`${account}:${id}`)).catch(() => null);
  return chat ? { conversation: chat.conversation, generations: chat.generations } : null;
}

/** This account's conversations on this device, newest first. */
export async function listChats(account: string): Promise<ConversationSummary[]> {
  const chats = (await run<KeptChat[]>("readonly", (store) => store.index("account").getAll(account)).catch(() => null)) ?? [];
  return chats.map(({ id, title, updated_at }) => ({ id, title, updated_at })).sort((a, b) => b.updated_at.localeCompare(a.updated_at));
}

/** The conversation this device last saw something made in, with a look at it. */
export interface LastMade extends Pick<Generation, "image" | "video" | "artwork"> {
  id: string;
  title: string;
  kind: Generation["request"]["kind"];
  /** How many of that kind it has made. */
  count: number;
}

export async function lastMade(account: string): Promise<LastMade | null> {
  const chats = (await run<KeptChat[]>("readonly", (store) => store.index("account").getAll(account)).catch(() => null)) ?? [];
  for (const { id, title, conversation, generations } of chats.sort((a, b) => b.updated_at.localeCompare(a.updated_at))) {
    const made = conversation.messages.flatMap((message) => (message.role === "agent" ? message.generation_ids : [])).flatMap((made) => generations[made] ?? []).filter(({ state }) => state === "succeeded");
    const last = made.at(-1);
    if (last) return { id, title, kind: last.request.kind, count: made.filter(({ request }) => request.kind === last.request.kind).length, image: last.image, video: last.video, artwork: last.artwork };
  }
  return null;
}
