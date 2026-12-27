/** What a change was about, which is what the record can be narrowed to. */
export const ACTIVITY_KINDS = ["money", "keys", "people", "agents", "service", "settings"] as const;
export type ActivityKind = (typeof ACTIVITY_KINDS)[number];

/** Something with a name, and its page when it has one. */
export interface Named {
  name: string;
  href?: string;
}

/** One change, told as a sentence. */
export interface Story {
  id: string;
  /** ISO 8601. */
  at: string;
  who: { id: string; name: string; agent: boolean };
  /** What its mark says it was to. Null for a change no kind has, such as one with an old name. */
  kind: ActivityKind | null;
  /** What they did, to read on from their name. Plain words are quiet, and what has a name stands out. */
  said: ReadonlyArray<string | Named>;
  /** Why it didn't go through. Null for a change that did. */
  failed: string | null;
  /** The phone it was made on. */
  phone: string | null;
  /** The id of what it was made to, for whoever needs it. */
  target: string | null;
  /** What the sentence leaves out. */
  more: ReadonlyArray<readonly [label: string, value: string]>;
  /** How several like it are told as one: "revoked", "keys". Null for one whose own words matter, such as an amount. */
  many: { did: string; things: string } | null;
  /** What it was made to, for a line of its own under those told as one. */
  about: Named | null;
}

/** A change, or several like it in a row told as one, newest first. */
export type Told = { story: Story; each: null } | { story: Story; each: ReadonlyArray<Story> };

const alike = (a: Story, b: Story): boolean =>
  a.many !== null && b.many !== null && a.failed === null && b.failed === null && a.many.did === b.many.did && a.many.things === b.many.things && a.who.id === b.who.id && a.phone === b.phone;

/** Tells the same thing done several times in a row, by one person on one day, as one: "revoked 4 keys". */
export function folded(stories: ReadonlyArray<Story>, dayOf: (at: string) => string): Told[] {
  const runs: Story[][] = [];
  for (const story of stories) {
    const run = runs.at(-1);
    const last = run?.at(-1);
    if (run && last && alike(last, story) && dayOf(last.at) === dayOf(story.at)) run.push(story);
    else runs.push([story]);
  }
  return runs.map((each) => {
    const story = each[0] as Story;
    if (each.length === 1 || !story.many) return { story, each: null };
    return { story: { ...story, said: [`${story.many.did} ${each.length} ${story.many.things}`] }, each };
  });
}

/** How far back the record is read: any time, the last so many days, or from one day to another (YYYY-MM-DD), either of which can be left open. */
export type ActivityWhen = "any" | "today" | "week" | "month" | { from: string | null; to: string | null };

export interface ActivityFilter {
  kinds: ReadonlyArray<ActivityKind>;
  people: ReadonlyArray<string>;
  when: ActivityWhen;
}

export const isFiltered = ({ kinds, people, when }: ActivityFilter): boolean => kinds.length > 0 || people.length > 0 || when !== "any";
