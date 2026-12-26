/** On the answer to an action the server doesn't know: the page was made by an earlier version of the site. */
export const UNKNOWN_ACTION_HEADER = "x-nextjs-action-not-found";

/**
 * Watches a page's requests for the answer an old page gets once the site has been updated. Nothing it asks for
 * can go through any more, whichever part of it asks, so it is told apart here and not where each one fails.
 */
export function watchOutdated(page: { fetch: typeof fetch }, found: () => void): () => void {
  const before = page.fetch;
  const watching: typeof fetch = async (...request) => {
    const answer = await before.apply(page, request);
    if (answer.headers.get(UNKNOWN_ACTION_HEADER) === "1") found();
    return answer;
  };
  page.fetch = watching;
  return () => {
    if (page.fetch === watching) page.fetch = before;
  };
}
