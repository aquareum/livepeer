export interface RecentOptions {
  /** How long an answer is given again without asking. */
  freshMs: number;
  /** How long after it was read an answer is still given at once, while a newer one is read behind it. */
  keptMs: number;
}

/**
 * Remembers the last answer for each key. Callers at the same moment share one read, and a failed read is never
 * remembered. A caller that acts on the answer can ask for `current`, which waits instead of taking an older one.
 * What it answers is shared, so callers must not change it.
 */
export function recent<T>({ freshMs, keptMs }: RecentOptions): (key: string, read: () => Promise<T>, current?: boolean) => Promise<T> {
  const answers = new Map<string, { at: number; value: T }>();
  const reading = new Map<string, Promise<T>>();
  return (key, read, current = false) => {
    const known = answers.get(key);
    const age = known ? Date.now() - known.at : Infinity;
    if (known && age < freshMs) return Promise.resolve(known.value);
    let work = reading.get(key);
    if (!work) {
      work = read()
        .then((value) => {
          answers.set(key, { at: Date.now(), value });
          return value;
        })
        .finally(() => reading.delete(key));
      reading.set(key, work);
    }
    if (!known || current || age >= keptMs) return work;
    // Whoever is given the older answer isn't told that a newer one couldn't be read.
    work.catch(() => undefined);
    return Promise.resolve(known.value);
  };
}
