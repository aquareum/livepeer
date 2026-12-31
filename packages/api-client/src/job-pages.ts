/** The most jobs the engine lists in one answer. */
export const JOBS_PAGE_MAX = 500;

interface Listed {
  id: string;
  created_at: string;
}

/**
 * Every job asked for before a moment and at or after another, newest first, a page at a time: the engine lists its
 * newest and takes only a time to read back from. Each page is asked for when it is wanted, so whoever stops, stops
 * the reading.
 */
export async function* jobPages<Job extends Listed>(read: (limit: number, before?: string) => Promise<ReadonlyArray<Job>>, { from, until }: { from?: string | undefined; until?: string | undefined } = {}, size = JOBS_PAGE_MAX): AsyncGenerator<Job[]> {
  const first = from ? Date.parse(from) : -Infinity;
  let before = until;
  let seen = new Set<string>();
  for (;;) {
    const page = await read(size, before);
    const fresh = page.filter((job) => !seen.has(job.id) && Date.parse(job.created_at) >= first);
    if (fresh.length > 0) yield fresh;
    const last = page.at(-1);
    if (!last || page.length < size || Date.parse(last.created_at) < first) return;
    // Jobs can share a moment, and reading back from it exactly would lose the ones on the next page. So the pages
    // overlap by a millisecond, unless a whole page was one millisecond and that would read it again.
    const overlapping = new Date(Date.parse(last.created_at) + 1).toISOString();
    before = page.every((job) => seen.has(job.id)) ? last.created_at : overlapping;
    seen = new Set(page.map((job) => job.id));
  }
}
