/** Gateways open to anyone, which whoever runs this Studio lists. Each owner has to have asked (`docs/any-gateway.md`). */
export interface Listed {
  url: string;
  /** What it costs to use, in a few words. */
  price: string;
  recommended: boolean;
  /** Its owner's own pages, for whoever wants to read them before signing in. */
  terms: string | null;
  privacy: string | null;
}

export function listedIn(setting: string | undefined): Listed[] {
  if (!setting?.trim()) return [];
  const wrong = (): never => {
    throw new Error('GATEWAYS should look like [{"url":"https://video.example.com","price":"Free to start","recommended":true}].');
  };
  let given: unknown;
  try {
    given = JSON.parse(setting);
  } catch {
    return wrong();
  }
  if (!Array.isArray(given)) return wrong();
  return given.map((one: unknown): Listed => {
    const { url, price, recommended, terms, privacy } = (one ?? {}) as Record<string, unknown>;
    if (typeof url !== "string" || !URL.canParse(url) || typeof price !== "string" || !price.trim()) return wrong();
    const page = (address: unknown) => (address === undefined ? null : typeof address === "string" && URL.canParse(address) && new URL(address).protocol === "https:" ? address : wrong());
    return { url: new URL(url).origin, price: price.trim(), recommended: recommended === true, terms: page(terms), privacy: page(privacy) };
  });
}
