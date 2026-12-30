/** Livepeer's own mark, wherever an instance or Studio serves it. Its tab icons are beside it. */
const OURS = /livepeer-symbol\.svg$/;

export interface TabIcons {
  icon: string | Array<{ url: string; type: string; sizes: string }>;
  apple?: string;
}

/**
 * The icons a browser shows on a page's tab and a phone on its home screen, from the brand's square mark. Livepeer's
 * has drawings of its own for them, which stay sharp and show on a dark tab. Undefined with no mark, or with an
 * uploaded one: that is kept inside the config, and would be sent again with every page.
 */
export function tabIcons(symbol: string | null | undefined): TabIcons | undefined {
  if (!symbol || symbol.startsWith("data:")) return undefined;
  if (!OURS.test(symbol)) return { icon: symbol };
  const beside = (file: string) => symbol.replace(OURS, file);
  return {
    // The picture is for browsers that can't show an SVG on a tab. The rest take the SVG, which says it fits any size.
    icon: [
      { url: beside("livepeer-tab-icon.png"), type: "image/png", sizes: "120x120" },
      { url: beside("livepeer-tab-icon.svg"), type: "image/svg+xml", sizes: "any" },
    ],
    apple: beside("livepeer-home-screen-icon.png"),
  };
}
