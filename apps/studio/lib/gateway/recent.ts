/** What gateways lately said of themselves, so that opening a page doesn't ask again each time. */
const KEPT_MS = 60_000;
const MOST = 200;
const answers = new Map<string, { answer: Promise<unknown>; until: number }>();

export function recent<T>(gateway: string, ask: () => Promise<T>): Promise<T> {
  const known = answers.get(gateway);
  if (known && known.until > Date.now()) return known.answer as Promise<T>;
  const answer = ask();
  answers.delete(gateway);
  answers.set(gateway, { answer, until: Date.now() + KEPT_MS });
  // One that didn't answer is asked again by whoever comes next.
  answer.catch(() => answers.get(gateway)?.answer === answer && answers.delete(gateway));
  const [oldest] = answers.keys();
  if (answers.size > MOST && oldest) answers.delete(oldest);
  return answer;
}
