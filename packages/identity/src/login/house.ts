/** What every instance is called and marked with until its owner changes it (`packages/config/presets/full.json`). */
const NAME = "Livepeer";
const SYMBOL = "/livepeer-symbol.svg";

/**
 * Whether the instance goes by Livepeer's own name and mark. Its pages are then drawn as the app's are (`hasOwnBrand`
 * in `@livepeer/config`): the title in squares, and dots along the bottom. The app someone is on their way to doesn't count.
 */
export const isHouse = (realm: { name: string; displayName?: string | undefined }, symbolUrl: string): boolean =>
  (realm.displayName || realm.name) === NAME && symbolUrl.endsWith(SYMBOL);
