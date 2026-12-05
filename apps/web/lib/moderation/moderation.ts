import { randomUUID } from "node:crypto";

import type { Character, CharacterBlock, CharacterReport, ReportReason } from "@livepeer/api-client";

export interface StoredReport extends CharacterReport {
  /** Who reported it, so one person can't flood the queue. Never sent to anyone. */
  reporter: string;
  /** Who made a kept character, by their id. Null for a sample character, and once that account is deleted. */
  authorId: string | null;
}

export interface StoredBlock extends CharacterBlock {
  userId: string;
  /** Who made a kept character, by their id: everything else of theirs is hidden too. Null for a sample character. */
  authorId: string | null;
}

/** Who made which kept character. The instance's character store answers; without it only sample characters exist. */
export interface CharacterOwners {
  ownerOf(slug: string): Promise<string | null>;
  slugsOwnedBy(ownerIds: ReadonlyArray<string>): Promise<string[]>;
}

/** Where reports, blocks and takedowns are kept. One method per thing moderation needs of it. */
export interface ModerationStore {
  /**
   * Files a report and answers with it as kept. One person has at most one open report of a character: a
   * second one changes the first one's reason and note, and that first report is the answer.
   */
  fileReport(report: StoredReport): Promise<StoredReport>;
  reports(): Promise<StoredReport[]>;
  /**
   * Records the operator's decision. Hiding takes the character down and closes its other open reports with
   * it, all as one step. Null when there is no such report.
   */
  resolve(id: string, outcome: "dismissed" | "hidden"): Promise<StoredReport | null>;
  /** Blocking twice is the same as blocking once. */
  block(block: StoredBlock): Promise<void>;
  blocksOf(userId: string): Promise<StoredBlock[]>;
  /** The slugs of the characters taken down. */
  hidden(): Promise<string[]>;
  /** Removes a person's blocks and takes their id off their reports, as the sender and as the maker. Blocks of them go too. */
  forget(userId: string): Promise<void>;
}

/** Reports, blocks and characters taken down: what the stores require of an app with characters people share. */
export interface Moderation {
  /** Files a report. A second report of the same character by the same person updates the first while it's open. */
  report(userId: string, character: Character, reason: ReportReason, note: string | null): Promise<CharacterReport>;
  /** Hides a character, and everything else by its author, from this person. */
  block(userId: string, character: Character): Promise<CharacterBlock>;
  /** What this person, or a guest with null, may see: nothing taken down, nothing they blocked. */
  visible(userId: string | null): Promise<(character: Character) => boolean>;
  /** The slugs of the characters taken down. */
  takenDown(): Promise<string[]>;
  /** Every report, open ones first, newest first. */
  reports(): Promise<CharacterReport[]>;
  /**
   * The same for the operator's queue, with the maker of a kept character named. `names` reads names from
   * sign-in when the page is drawn; they are never kept.
   */
  reportsWithMakers(names: (ids: string[]) => Promise<Map<string, string>>): Promise<CharacterReport[]>;
  /** The operator's decision on a report. Hiding takes the character down and closes its other open reports. */
  resolve(id: string, outcome: "dismissed" | "hidden"): Promise<CharacterReport | null>;
  /** Forgets a deleted account: its blocks go, and its reports stay without saying who sent them. */
  forget(userId: string): Promise<void>;
}

const publicReport = ({ reporter: _reporter, authorId: _authorId, ...report }: StoredReport): CharacterReport => report;
const inOrder = (a: StoredReport, b: StoredReport) => Number(b.state === "open") - Number(a.state === "open") || b.created_at.localeCompare(a.created_at);

export function moderation(store: ModerationStore, owners: CharacterOwners | null = null, now: () => Date = () => new Date()): Moderation {
  const makerOf = async (slug: string): Promise<string | null> => (await owners?.ownerOf(slug)) ?? null;
  return {
    async report(userId, character, reason, note) {
      return publicReport(await store.fileReport({ id: `rep_${randomUUID()}`, authorId: await makerOf(character.slug), character_slug: character.slug, character_name: character.name, author: character.author, reason, note, created_at: now().toISOString(), state: "open", reporter: userId }));
    },
    async block(userId, character) {
      const block = { character_slug: character.slug, author: character.author };
      await store.block({ ...block, userId, authorId: await makerOf(character.slug) });
      return block;
    },
    async visible(userId) {
      const [mine, hidden] = await Promise.all([userId === null ? [] : store.blocksOf(userId), store.hidden()]);
      const taken = new Set(hidden);
      const slugs = new Set(mine.map((entry) => entry.character_slug));
      // A kept character has no author to show, so an empty one names nobody.
      const authors = new Set(mine.map((entry) => entry.author).filter((author) => author !== ""));
      const makers = [...new Set(mine.flatMap((entry) => entry.authorId ?? []))];
      const theirs = new Set(owners && makers.length > 0 ? await owners.slugsOwnedBy(makers) : []);
      return (character) => !taken.has(character.slug) && (character.mine || (!slugs.has(character.slug) && !authors.has(character.author) && !theirs.has(character.slug)));
    },
    async reports() {
      return (await store.reports()).sort(inOrder).map(publicReport);
    },
    async reportsWithMakers(names) {
      const all = (await store.reports()).sort(inOrder);
      const known = await names([...new Set(all.flatMap((entry) => (entry.author === "" && entry.authorId ? [entry.authorId] : [])))]);
      return all.map((entry) => publicReport(entry.author === "" && entry.authorId ? { ...entry, author: known.get(entry.authorId) ?? "" } : entry));
    },
    takenDown: () => store.hidden(),
    forget: (userId) => store.forget(userId),
    async resolve(id, outcome) {
      const report = await store.resolve(id, outcome);
      return report && publicReport(report);
    },
  };
}
