import type { MediaStore } from "./media";
import type { Character, CharacterInput, CharacterPicture, MockArtwork } from "./types";

/**
 * Characters as an instance on the network keeps them (`docs/characters.md`). A character is what a person
 * wrote about someone to put on screen. It belongs to the person who made it, named here by an opaque id and
 * never by a name. The rules are here; where the rows are kept is the store's business.
 */

/** How many characters one person may have. */
export const MAX_CHARACTERS = 50;
/** The longest each of a character's fields may be. */
export const CHARACTER_LIMITS = { name: 40, tagline: 80, description: 2000, greeting: 300, look: 400 } as const;
/** How many pictures one character may have. The first is the portrait. */
export const MAX_PICTURES = 4;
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
  /** Whether everyone in the workspace it was made in may use it. */
  shared: boolean;
  mature: boolean;
  /** The files that are their pictures, in order. The first is the portrait. */
  pictureIds: string[];
  /** When the owner said they have the right to use the pictures. Null with no pictures. */
  rightsConfirmedAt: string | null;
  /** Set while the owner is suspended. A held character is shown to its owner only. */
  heldAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CharacterChange = Partial<Pick<CharacterRecord, "name" | "tagline" | "description" | "greeting" | "look" | "visibility" | "shared" | "mature" | "pictureIds" | "rightsConfirmedAt">>;

export interface CharacterStore {
  insert(record: CharacterRecord): Promise<void>;
  findBySlug(slug: string): Promise<CharacterRecord | null>;
  /** A person's own characters, newest first. */
  listForOwner(ownerId: string): Promise<CharacterRecord[]>;
  /** Characters shared with everyone whose owner is not suspended, newest first. */
  listShared(limit: number): Promise<CharacterRecord[]>;
  /** What people shared in a workspace, apart from those of someone suspended, newest first. */
  listSharedIn(workspaceId: string, limit: number): Promise<CharacterRecord[]>;
  countForOwner(ownerId: string): Promise<number>;
  /** Changes a person's own character and answers with it as it now stands. Null when it isn't theirs. */
  update(slug: string, ownerId: string, change: CharacterChange, at: string): Promise<CharacterRecord | null>;
  /** Deletes a person's own character. False when it isn't theirs or doesn't exist. */
  remove(slug: string, ownerId: string): Promise<boolean>;
  /** Holds every character of a person (`at`), or releases them (null). Answers with how many. */
  setHeld(ownerId: string, at: string | null): Promise<number>;
  /** Deletes everything a person made, and everything made in `workspaces`. */
  deleteOwner(ownerId: string, workspaces: ReadonlyArray<string>): Promise<number>;
  /** The slugs of everything these people made. */
  slugsOwnedBy(ownerIds: ReadonlyArray<string>): Promise<string[]>;
  /** Takes a file off every character of a person that has it as a picture. Answers with how many had it. */
  dropPicture(ownerId: string, pictureId: string): Promise<number>;
}

export type CharacterRefusal = "too_many" | "invalid" | "rights_needed" | "photo_private" | "no_pictures_for_adults";

/** A file that may be a character's picture, as the rules need to know it. */
export interface PictureFile {
  id: string;
  url: string;
  /** Made on this instance by a job. Anything else came from a device. */
  made: boolean;
  /** Sent to be a character's picture, so it is in no library and goes when the character lets go of it. */
  own: boolean;
}

/** Where a character's pictures are: the instance's files. */
export interface CharacterPictures {
  /** A picture of this person's, by its id. Null when there is none, or it isn't theirs or isn't a picture. */
  find(ownerId: string, id: string): Promise<PictureFile | null>;
  /** Where a picture is read. */
  url(id: string): string;
  /** Removes a file that was sent to be a character's picture. */
  discard(ownerId: string, id: string): Promise<void>;
}

/** The instance's address for a file. It answers with a short-lived one on storage. */
export const pictureUrl = (id: string): string => `/api/media/${id}`;

/** A character's pictures over the instance's files. Only a person's own pictures count, never a workspace's. */
export function picturesOver(media: MediaStore): CharacterPictures {
  return {
    async find(ownerId, id) {
      const file = await media.find(id);
      if (!file || file.kind !== "image" || file.added_by !== ownerId) return null;
      return { id, url: pictureUrl(id), made: file.source === "generation", own: file.source === "character" };
    },
    url: pictureUrl,
    async discard(ownerId, id) {
      const file = await media.find(id);
      if (file?.source === "character" && file.added_by === ownerId) await media.remove({ userId: ownerId, workspaceId: file.workspace_id }, id);
    },
  };
}

/**
 * The pictures a character may carry, or why not (`docs/characters.md` section 7). A picture is how a model
 * is told to draw a particular face, so a photo from a device stays with the person who sent it.
 */
export async function allowedPictures(asked: { ids: ReadonlyArray<string>; visibility: "private" | "public"; mature: boolean; rights: boolean; find: (id: string) => Promise<PictureFile | null> }): Promise<PictureFile[]> {
  const ids = [...new Set(asked.ids)];
  if (ids.length === 0) return [];
  if (ids.length > MAX_PICTURES) throw new CharacterRefused("invalid", `A character can have up to ${MAX_PICTURES} pictures.`);
  if (asked.mature) throw new CharacterRefused("no_pictures_for_adults", "A character for adults only can't have pictures. Remove the pictures, or turn that off.");
  if (!asked.rights) throw new CharacterRefused("rights_needed", "Confirm that you have the right to use these pictures and that anyone shown in them has agreed.");
  const files = await Promise.all(ids.map((id) => asked.find(id)));
  if (files.some((file) => file === null)) throw new CharacterRefused("invalid", "One of those pictures isn't yours to use any more. Choose it again.");
  const found = files as PictureFile[];
  if (asked.visibility === "public" && found.some((file) => !file.made)) {
    throw new CharacterRefused("photo_private", "A shared character can only have pictures made here. Remove the photo you uploaded, or keep the character private.");
  }
  return found;
}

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
  /**
   * What one person, or a guest with null, can see: their own first, then what others shared. `workspaceId`, here and
   * below, is the workspace they are working in: a character is its maker's own only where it was made.
   */
  list(viewer: string | null, filter?: CharacterListFilter, workspaceId?: string | null): Promise<Character[]>;
  /** One character, if this person may see it: their own, or one shared by someone who is not suspended. */
  get(viewer: string | null, slug: string, workspaceId?: string | null): Promise<Character | null>;
  /** `held` makes it for someone who is suspended: it is shown to others once they are resumed. */
  create(ownerId: string, input: CharacterInput, options?: { held?: boolean; workspaceId?: string | null }): Promise<Character>;
  /** Changes a person's own character. Null when it isn't theirs. */
  update(ownerId: string, slug: string, change: Partial<CharacterInput>, workspaceId?: string | null): Promise<Character | null>;
  remove(ownerId: string, slug: string, workspaceId?: string | null): Promise<boolean>;
  /** A file left a person's library: no character of theirs keeps it as a picture. */
  dropPicture(ownerId: string, pictureId: string): Promise<number>;
  /** A person was suspended: what they shared is hidden from everyone else until `release`. */
  hold(ownerId: string): Promise<number>;
  release(ownerId: string): Promise<number>;
  /** An account is being deleted: every character of theirs goes, and everyone's in `workspaces`, which go with it. */
  forget(ownerId: string, workspaces?: ReadonlyArray<string>): Promise<number>;
  /** Who made a character, by their id. For moderation, never for showing. */
  ownerOf(slug: string): Promise<string | null>;
  slugsOwnedBy(ownerIds: ReadonlyArray<string>): Promise<string[]>;
}

export interface CharactersOptions {
  store: CharacterStore;
  /** The instance's files. Without them a character can have no pictures. */
  pictures?: CharacterPictures;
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

/** Whether a person is where a character of theirs was made. Someone's own workspace has their id, and holds what names none. */
const madeHere = (record: CharacterRecord, viewer: string | null, workspaceId: string | null): boolean => viewer !== null && record.ownerId === viewer && (record.workspaceId ?? viewer) === (workspaceId ?? viewer);

const shown = (record: CharacterRecord, mine: boolean, url: (id: string) => string = pictureUrl): Character => ({
  slug: record.slug,
  name: record.name,
  tagline: record.tagline,
  description: record.description,
  greeting: record.greeting,
  look: record.look,
  // The only name the instance could give is the person's own, which stays with sign-in.
  author: "",
  visibility: record.visibility,
  shared: record.shared,
  mature: record.mature,
  // Calls wait for sessions on the engine, and nothing counts chats or ratings.
  calls: false,
  tags: [],
  rating: 0,
  chats: 0,
  mine,
  image: record.pictureIds[0] ? url(record.pictureIds[0]) : null,
  pictures: record.pictureIds.map((id): CharacterPicture => ({ id, url: url(id) })),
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
  if (input.shared !== undefined) change.shared = input.shared === true;
  if (input.mature !== undefined) change.mature = input.mature === true;
  const required = ["name", "description", "greeting"] as const;
  if (required.some((key) => (whole ? !change[key] : change[key] === ""))) {
    throw new CharacterRefused("invalid", "A character needs a name, who they are and how they open.");
  }
  return change;
}

const NO_PICTURES: CharacterPictures = { find: async () => null, url: pictureUrl, discard: async () => undefined };

export function createCharacters({ store, pictures = NO_PICTURES, now = Date.now }: CharactersOptions): Characters {
  const iso = () => new Date(now()).toISOString();
  const show = (record: CharacterRecord, mine = true): Character => shown(record, mine, pictures.url);
  /** Removes the files that were only ever a character's pictures, once nothing shows them. Best effort: a file left behind is in nobody's library. */
  const discard = async (ownerId: string, ids: ReadonlyArray<string>): Promise<void> => {
    await Promise.all(ids.map((id) => pictures.discard(ownerId, id).catch(() => undefined)));
  };
  const sees = (record: CharacterRecord, viewer: string | null, workspaceId: string | null): boolean =>
    madeHere(record, viewer, workspaceId) || (record.heldAt === null && (record.visibility === "public" || (record.shared && workspaceId !== null && record.workspaceId === workspaceId)));

  return {
    async list(viewer, filter = {}, workspaceId = null) {
      const [all, everyones, here] = await Promise.all([
        viewer !== null && filter.scope !== "public" ? store.listForOwner(viewer) : [],
        filter.scope !== "mine" ? store.listShared(SHARED_LISTED) : [],
        filter.scope !== "mine" && workspaceId !== null ? store.listSharedIn(workspaceId, SHARED_LISTED) : [],
      ]);
      const mine = all.filter((record) => madeHere(record, viewer, workspaceId));
      const shared = [...here, ...everyones.filter((record) => !here.some((other) => other.id === record.id))];
      // "public" lists what is shared, the person's own shared ones included, as the sample cast is listed.
      const own = filter.scope === "public" ? [] : mine;
      const others = shared.filter((record) => filter.scope === "public" || !madeHere(record, viewer, workspaceId));
      const query = filter.query?.trim().toLowerCase();
      return [...own, ...others]
        .filter((record) => (filter.includeMature || !record.mature) && (!query || [record.name, record.tagline, record.description].some((text) => text.toLowerCase().includes(query))))
        .map((record) => show(record, madeHere(record, viewer, workspaceId)));
    },

    async get(viewer, slug, workspaceId = null) {
      const record = await store.findBySlug(slug);
      return record && sees(record, viewer, workspaceId) ? show(record, madeHere(record, viewer, workspaceId)) : null;
    },

    async create(ownerId, input, { held = false, workspaceId = null } = {}) {
      const fields = cleaned(input, true);
      if ((await store.countForOwner(ownerId)) >= MAX_CHARACTERS) {
        throw new CharacterRefused("too_many", `You have ${MAX_CHARACTERS} characters, which is the most an account can have. Delete one to make another.`);
      }
      const at = iso();
      const files = await allowedPictures({ ids: input.picture_ids ?? [], visibility: fields.visibility ?? "private", mature: fields.mature ?? false, rights: input.rights_confirmed === true, find: (id) => pictures.find(ownerId, id) });
      const record: CharacterRecord = {
        id: `chr_${crypto.randomUUID().replaceAll("-", "")}`,
        slug: slugFor(fields.name ?? ""),
        ownerId,
        workspaceId,
        name: fields.name ?? "",
        tagline: fields.tagline ?? "",
        description: fields.description ?? "",
        greeting: fields.greeting ?? "",
        look: fields.look ?? "",
        visibility: fields.visibility ?? "private",
        shared: fields.shared ?? false,
        mature: fields.mature ?? false,
        pictureIds: files.map((file) => file.id),
        rightsConfirmedAt: files.length > 0 ? at : null,
        heldAt: held ? at : null,
        createdAt: at,
        updatedAt: at,
      };
      await store.insert(record);
      return show(record);
    },

    async update(ownerId, slug, change, workspaceId = null) {
      const before = await store.findBySlug(slug);
      if (!before || !madeHere(before, ownerId, workspaceId)) return null;
      const fields = cleaned(change, false);
      const at = iso();
      let dropped: string[] = [];
      // Pictures, sharing and "for adults only" are judged together, against the character as it will be.
      if (change.picture_ids !== undefined || fields.visibility !== undefined || fields.mature !== undefined) {
        const files = await allowedPictures({
          ids: change.picture_ids ?? before.pictureIds,
          visibility: fields.visibility ?? before.visibility,
          mature: fields.mature ?? before.mature,
          rights: change.rights_confirmed === true || before.rightsConfirmedAt !== null,
          find: (id) => pictures.find(ownerId, id),
        });
        fields.pictureIds = files.map((file) => file.id);
        fields.rightsConfirmedAt = files.length === 0 ? null : (before.rightsConfirmedAt ?? at);
        dropped = before.pictureIds.filter((id) => !fields.pictureIds?.includes(id));
      }
      const record = await store.update(slug, ownerId, fields, at);
      if (record) await discard(ownerId, dropped);
      return record ? show(record) : null;
    },

    async remove(ownerId, slug, workspaceId = null) {
      const record = await store.findBySlug(slug);
      if (!record || !madeHere(record, ownerId, workspaceId) || !(await store.remove(slug, ownerId))) return false;
      await discard(ownerId, record.pictureIds);
      return true;
    },
    dropPicture: (ownerId, pictureId) => store.dropPicture(ownerId, pictureId),
    hold: (ownerId) => store.setHeld(ownerId, iso()),
    release: (ownerId) => store.setHeld(ownerId, null),
    forget: (ownerId, workspaces = []) => store.deleteOwner(ownerId, workspaces),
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
      rows.set(record.slug, { ...record, pictureIds: [...record.pictureIds] });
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
    async listSharedIn(workspaceId, limit) {
      return all().filter((row) => row.workspaceId === workspaceId && row.shared && row.heldAt === null).slice(0, limit).map((row) => ({ ...row }));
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
    async deleteOwner(ownerId, workspaces) {
      const mine = all().filter((row) => row.ownerId === ownerId || (row.workspaceId !== null && workspaces.includes(row.workspaceId)));
      for (const row of mine) rows.delete(row.slug);
      return mine.length;
    },
    async slugsOwnedBy(ownerIds) {
      return all().filter((row) => ownerIds.includes(row.ownerId)).map((row) => row.slug);
    },
    async dropPicture(ownerId, pictureId) {
      const had = all().filter((row) => row.ownerId === ownerId && row.pictureIds.includes(pictureId));
      for (const row of had) {
        row.pictureIds = row.pictureIds.filter((id) => id !== pictureId);
        if (row.pictureIds.length === 0) row.rightsConfirmedAt = null;
      }
      return had.length;
    },
  };
}
