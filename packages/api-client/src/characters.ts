import type { Character, CharacterInput, MockArtwork } from "./types";

/**
 * Characters as an instance on the network keeps them (`docs/characters.md`). A character is what a person
 * wrote about someone to put on screen. It belongs to the person who made it, named here by an opaque id and
 * never by a name. The rules are here; where the rows are kept is the store's business.
 */

/** How many characters one person may have. */
export const MAX_CHARACTERS = 50;
/** The longest each of a character's fields may be. */
export const CHARACTER_LIMITS = { name: 40, tagline: 80, description: 2000, greeting: 300, look: 400 } as const;
/** How many shared characters a list reads. */
const SHARED_LISTED = 200;

export interface CharacterRecord {
  id: string;
  /** The public handle, set once: a rename keeps every link. */
  slug: string;
  ownerId: string;
  /** Null: the person's own. A workspace's characters wait for workspaces to be real. */
  workspaceId: string | null;
  name: string;
  tagline: string;
  description: string;
  greeting: string;
  look: string;
  visibility: "private" | "public";
  mature: boolean;
  /** Set while the owner is suspended. A held character is shown to its owner only. */
  heldAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CharacterChange = Partial<Pick<CharacterRecord, "name" | "tagline" | "description" | "greeting" | "look" | "visibility" | "mature">>;

export interface CharacterStore {
  insert(record: CharacterRecord): Promise<void>;
  findBySlug(slug: string): Promise<CharacterRecord | null>;
  /** A person's own characters, newest first. */
  listForOwner(ownerId: string): Promise<CharacterRecord[]>;
  /** Characters shared with everyone whose owner is not suspended, newest first. */
  listShared(limit: number): Promise<CharacterRecord[]>;
  countForOwner(ownerId: string): Promise<number>;
  /** Changes a person's own character and answers with it as it now stands. Null when it isn't theirs. */
  update(slug: string, ownerId: string, change: CharacterChange, at: string): Promise<CharacterRecord | null>;
  /** Deletes a person's own character. False when it isn't theirs or doesn't exist. */
  remove(slug: string, ownerId: string): Promise<boolean>;
  /** Holds every character of a person (`at`), or releases them (null). Answers with how many. */
  setHeld(ownerId: string, at: string | null): Promise<number>;
  deleteOwner(ownerId: string): Promise<number>;
  /** The slugs of everything these people made. */
  slugsOwnedBy(ownerIds: ReadonlyArray<string>): Promise<string[]>;
}

export type CharacterRefusal = "too_many" | "invalid";

export class CharacterRefused extends Error {
  readonly code: CharacterRefusal;
  constructor(code: CharacterRefusal, message: string) {
    super(message);
    this.name = "CharacterRefused";
    this.code = code;
  }
}

export interface CharacterListFilter {
  scope?: "mine" | "public";
  query?: string;
  /** Include characters for adults only. Off unless the instance and the person both allow it. */
  includeMature?: boolean;
}

export interface Characters {
  /** What one person, or a guest with null, can see: their own first, then what others shared. */
  list(viewer: string | null, filter?: CharacterListFilter): Promise<Character[]>;
  /** One character, if this person may see it: their own, or one shared by someone who is not suspended. */
  get(viewer: string | null, slug: string): Promise<Character | null>;
  /** `held` makes it for someone who is suspended: it is shown to others once they are resumed. */
  create(ownerId: string, input: CharacterInput, options?: { held?: boolean }): Promise<Character>;
  /** Changes a person's own character. Null when it isn't theirs. */
  update(ownerId: string, slug: string, change: Partial<CharacterInput>): Promise<Character | null>;
  remove(ownerId: string, slug: string): Promise<boolean>;
  /** A person was suspended: what they shared is hidden from everyone else until `release`. */
  hold(ownerId: string): Promise<number>;
  release(ownerId: string): Promise<number>;
  /** An account is being deleted: every character of theirs goes. */
  forget(ownerId: string): Promise<number>;
  /** Who made a character, by their id. For moderation, never for showing. */
  ownerOf(slug: string): Promise<string | null>;
  slugsOwnedBy(ownerIds: ReadonlyArray<string>): Promise<string[]>;
}

export interface CharactersOptions {
  store: CharacterStore;
  now?: () => number;
}

const SLUG_ALPHABET = "abcdefghijkmnpqrstuvwxyz23456789";

/** Six characters nobody could guess, so a slug never shows that someone else used the name. */
function suffix(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(6)), (byte) => SLUG_ALPHABET[byte % SLUG_ALPHABET.length]).join("");
}

function slugFor(name: string): string {
  const stem = name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40).replace(/-$/, "");
  return `${stem || "character"}-${suffix()}`;
}

/** The colours a character without a portrait is drawn in, from its slug, so they never change. */
function artworkFor(slug: string): MockArtwork {
  let hash = 0;
  for (const char of slug) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return { hues: [hash % 360, (hash + 60) % 360, (hash + 210) % 360], seed: hash % 97 };
}

/** What a model is told about how a character looks: their look, or their description when no look was written. */
export function lookOf(character: Pick<Character, "look" | "description">): string {
  return (character.look.trim() || character.description.trim()).slice(0, CHARACTER_LIMITS.look);
}

/** A scene with a cast character's look in front of it, as a model is asked for it. */
export function castPrompt(character: Pick<Character, "name" | "look" | "description">, scene: string): string {
  const look = lookOf(character);
  return look ? `${character.name}: ${look}\n\n${scene.trim()}` : scene.trim();
}

const shown = (record: CharacterRecord, viewer: string | null): Character => ({
  slug: record.slug,
  name: record.name,
  tagline: record.tagline,
  description: record.description,
  greeting: record.greeting,
  look: record.look,
  // The only name the instance could give is the person's own, which stays with sign-in.
  author: "",
  visibility: record.visibility,
  mature: record.mature,
  // Calls wait for sessions on the engine, and nothing counts chats or ratings.
  calls: false,
  tags: [],
  rating: 0,
  chats: 0,
  mine: viewer !== null && record.ownerId === viewer,
  image: null,
  artwork: artworkFor(record.slug),
});

function cleaned(input: Partial<CharacterInput>, whole: boolean): CharacterChange {
  const change: CharacterChange = {};
  for (const key of ["name", "tagline", "description", "greeting", "look"] as const) {
    const given = input[key];
    if (given === undefined) continue;
    const value = given.trim();
    if (value.length > CHARACTER_LIMITS[key]) throw new CharacterRefused("invalid", `${key} is longer than ${CHARACTER_LIMITS[key]} characters.`);
    change[key] = value;
  }
  if (input.visibility !== undefined) change.visibility = input.visibility === "public" ? "public" : "private";
  if (input.mature !== undefined) change.mature = input.mature === true;
  const required = ["name", "description", "greeting"] as const;
  if (required.some((key) => (whole ? !change[key] : change[key] === ""))) {
    throw new CharacterRefused("invalid", "A character needs a name, who they are and how they open.");
  }
  return change;
}

export function createCharacters({ store, now = Date.now }: CharactersOptions): Characters {
  const iso = () => new Date(now()).toISOString();
  const sees = (record: CharacterRecord, viewer: string | null): boolean => record.ownerId === viewer || (record.visibility === "public" && record.heldAt === null);

  return {
    async list(viewer, filter = {}) {
      const [mine, shared] = await Promise.all([
        viewer !== null && filter.scope !== "public" ? store.listForOwner(viewer) : [],
        filter.scope !== "mine" ? store.listShared(SHARED_LISTED) : [],
      ]);
      // "public" lists what is shared, the person's own shared ones included, as the sample cast is listed.
      const own = filter.scope === "public" ? [] : mine;
      const others = shared.filter((record) => filter.scope === "public" || record.ownerId !== viewer);
      const query = filter.query?.trim().toLowerCase();
      return [...own, ...others]
        .filter((record) => (filter.includeMature || !record.mature) && (!query || [record.name, record.tagline, record.description].some((text) => text.toLowerCase().includes(query))))
        .map((record) => shown(record, viewer));
    },

    async get(viewer, slug) {
      const record = await store.findBySlug(slug);
      return record && sees(record, viewer) ? shown(record, viewer) : null;
    },

    async create(ownerId, input, { held = false } = {}) {
      const fields = cleaned(input, true);
      if ((await store.countForOwner(ownerId)) >= MAX_CHARACTERS) {
        throw new CharacterRefused("too_many", `You have ${MAX_CHARACTERS} characters, which is the most an account can have. Delete one to make another.`);
      }
      const at = iso();
      const record: CharacterRecord = {
        id: `chr_${crypto.randomUUID().replaceAll("-", "")}`,
        slug: slugFor(fields.name ?? ""),
        ownerId,
        workspaceId: null,
        name: fields.name ?? "",
        tagline: fields.tagline ?? "",
        description: fields.description ?? "",
        greeting: fields.greeting ?? "",
        look: fields.look ?? "",
        visibility: fields.visibility ?? "private",
        mature: fields.mature ?? false,
        heldAt: held ? at : null,
        createdAt: at,
        updatedAt: at,
      };
      await store.insert(record);
      return shown(record, ownerId);
    },

    async update(ownerId, slug, change) {
      const fields = cleaned(change, false);
      const record = await store.update(slug, ownerId, fields, iso());
      return record ? shown(record, ownerId) : null;
    },

    remove: (ownerId, slug) => store.remove(slug, ownerId),
    hold: (ownerId) => store.setHeld(ownerId, iso()),
    release: (ownerId) => store.setHeld(ownerId, null),
    forget: (ownerId) => store.deleteOwner(ownerId),
    ownerOf: async (slug) => (await store.findBySlug(slug))?.ownerId ?? null,
    slugsOwnedBy: (ownerIds) => (ownerIds.length === 0 ? Promise.resolve([]) : store.slugsOwnedBy(ownerIds)),
  };
}

/** Keeps characters in memory: tests, and nothing else. An instance keeps them in its database. */
export function memoryCharacterStore(): CharacterStore {
  const rows = new Map<string, CharacterRecord>();
  const newestFirst = (a: CharacterRecord, b: CharacterRecord) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  const all = () => [...rows.values()].sort(newestFirst);
  return {
    async insert(record) {
      rows.set(record.slug, { ...record });
    },
    async findBySlug(slug) {
      const row = rows.get(slug);
      return row ? { ...row } : null;
    },
    async listForOwner(ownerId) {
      return all().filter((row) => row.ownerId === ownerId).map((row) => ({ ...row }));
    },
    async listShared(limit) {
      return all().filter((row) => row.visibility === "public" && row.heldAt === null).slice(0, limit).map((row) => ({ ...row }));
    },
    async countForOwner(ownerId) {
      return all().filter((row) => row.ownerId === ownerId).length;
    },
    async update(slug, ownerId, change, at) {
      const row = rows.get(slug);
      if (!row || row.ownerId !== ownerId) return null;
      Object.assign(row, change, { updatedAt: at });
      return { ...row };
    },
    async remove(slug, ownerId) {
      const row = rows.get(slug);
      if (!row || row.ownerId !== ownerId) return false;
      return rows.delete(slug);
    },
    async setHeld(ownerId, at) {
      const mine = all().filter((row) => row.ownerId === ownerId);
      for (const row of mine) row.heldAt = at;
      return mine.length;
    },
    async deleteOwner(ownerId) {
      const mine = all().filter((row) => row.ownerId === ownerId);
      for (const row of mine) rows.delete(row.slug);
      return mine.length;
    },
    async slugsOwnedBy(ownerIds) {
      return all().filter((row) => ownerIds.includes(row.ownerId)).map((row) => row.slug);
    },
  };
}
