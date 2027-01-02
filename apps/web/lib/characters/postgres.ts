import "server-only";

import type { CharacterRecord, CharacterStore } from "@livepeer/api-client";
import { and, count, desc, eq, inArray, isNull, or, schema, sql, type Database } from "@livepeer/db";

const { characters } = schema;

const record = (row: typeof characters.$inferSelect): CharacterRecord => ({
  id: row.id,
  slug: row.slug,
  ownerId: row.ownerId,
  workspaceId: row.workspaceId,
  name: row.name,
  tagline: row.tagline,
  description: row.description,
  greeting: row.greeting,
  look: row.look,
  visibility: row.visibility,
  shared: row.shared,
  mature: row.mature,
  pictureIds: row.pictureIds,
  rightsConfirmedAt: row.rightsConfirmedAt?.toISOString() ?? null,
  heldAt: row.heldAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
  updatedAt: row.updatedAt.toISOString(),
});

const newestFirst = [desc(characters.createdAt), desc(characters.id)];

/** Characters in Postgres, a row each. A change or a delete names the owner in its one statement, so nobody's reaches another's. */
export function postgresCharacterStore(db: Database): CharacterStore {
  return {
    async insert(character) {
      await db.insert(characters).values({ ...character, rightsConfirmedAt: character.rightsConfirmedAt ? new Date(character.rightsConfirmedAt) : null, heldAt: character.heldAt ? new Date(character.heldAt) : null, createdAt: new Date(character.createdAt), updatedAt: new Date(character.updatedAt) });
    },
    async findBySlug(slug) {
      const [row] = await db.select().from(characters).where(eq(characters.slug, slug));
      return row ? record(row) : null;
    },
    async listForOwner(ownerId) {
      return (await db.select().from(characters).where(eq(characters.ownerId, ownerId)).orderBy(...newestFirst)).map(record);
    },
    async listShared(limit) {
      return (await db.select().from(characters).where(and(eq(characters.visibility, "public"), isNull(characters.heldAt))).orderBy(...newestFirst).limit(limit)).map(record);
    },
    async listSharedIn(workspaceId, limit) {
      return (await db.select().from(characters).where(and(eq(characters.workspaceId, workspaceId), eq(characters.shared, true), isNull(characters.heldAt))).orderBy(...newestFirst).limit(limit)).map(record);
    },
    async countForOwner(ownerId) {
      const [row] = await db.select({ value: count() }).from(characters).where(eq(characters.ownerId, ownerId));
      return row?.value ?? 0;
    },
    async update(slug, ownerId, change, at) {
      const { rightsConfirmedAt, ...words } = change;
      const rights = rightsConfirmedAt === undefined ? {} : { rightsConfirmedAt: rightsConfirmedAt ? new Date(rightsConfirmedAt) : null };
      const [row] = await db.update(characters).set({ ...words, ...rights, updatedAt: new Date(at) }).where(and(eq(characters.slug, slug), eq(characters.ownerId, ownerId))).returning();
      return row ? record(row) : null;
    },
    async remove(slug, ownerId) {
      const rows = await db.delete(characters).where(and(eq(characters.slug, slug), eq(characters.ownerId, ownerId))).returning({ id: characters.id });
      return rows.length > 0;
    },
    async setHeld(ownerId, at) {
      const rows = await db.update(characters).set({ heldAt: at ? new Date(at) : null }).where(eq(characters.ownerId, ownerId)).returning({ id: characters.id });
      return rows.length;
    },
    async deleteOwner(ownerId, workspaces) {
      const rows = await db.delete(characters).where(or(eq(characters.ownerId, ownerId), inArray(characters.workspaceId, [...workspaces]))).returning({ id: characters.id });
      return rows.length;
    },
    async slugsOwnedBy(ownerIds) {
      if (ownerIds.length === 0) return [];
      return (await db.select({ slug: characters.slug }).from(characters).where(inArray(characters.ownerId, [...ownerIds]))).map((row) => row.slug);
    },
    async dropPicture(ownerId, pictureId) {
      // `jsonb - text` takes that string out of the array. With none left, the tick is asked for again.
      const left = sql`${characters.pictureIds} - ${pictureId}::text`;
      const rows = await db
        .update(characters)
        .set({ pictureIds: left, rightsConfirmedAt: sql`case when jsonb_array_length(${left}) = 0 then null else ${characters.rightsConfirmedAt} end` })
        .where(and(eq(characters.ownerId, ownerId), sql`${characters.pictureIds} ? ${pictureId}`))
        .returning({ id: characters.id });
      return rows.length;
    },
  };
}
