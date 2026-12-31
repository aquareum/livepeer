/**
 * Where the sidebar's open or closed state is kept: a cookie rather than local storage, so the server can
 * render the page with the sidebar as the person left it instead of opening it after load. Plain module,
 * so the server can read it too.
 */
export const SIDEBAR_COOKIE = "sidebar";

/** Open unless the person closed it. */
export function sidebarOpenFrom(cookie: string | undefined): boolean {
  return cookie !== "closed";
}

/**
 * The sidebar's sizes. Studio's shell and the admin's share a frame (the width, where the wordmark and
 * the icons start, the account at the foot), so moving between them moves nothing that is in both. Their entries differ: the admin has
 * three times as many to fit and is scanned; the app has a few, beside a roomier page.
 */
export const SIDEBAR = {
  /** Closed, it is the icons and the same space on either side of them. */
  width: "w-[60px] transition-[width] duration-[360ms] ease-drawer data-open:w-[248px]",
  /** Whatever is only there while it is open. It leaves before the edge arrives and comes back behind it. */
  words: "opacity-0 transition-opacity duration-100 group-data-open/side:opacity-100 group-data-open/side:delay-75 group-data-open/side:duration-200",
  /** At the end of an entry, and on the icon's shoulder once it is closed. */
  end: "absolute right-0.5 top-0.5 flex items-center transition-[right,top] duration-[360ms] ease-drawer group-data-open/side:right-2.5 group-data-open/side:top-[calc(50%-6px)]",
  /** Between the edge and the entries, above and below. */
  inset: "px-3 py-4",
  /** The logo, as a link home. */
  home: "flex h-8 w-max items-center gap-[7px] rounded-full px-2 text-foreground outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring",
  /** 12px, so each of the logo's twelve squares is a whole pixel. */
  wordmark: "h-3 w-auto shrink-0",
  entry: {
    app: "relative flex h-9 shrink-0 items-center gap-2.5 rounded-full px-2.5 text-body font-medium",
    admin: "relative flex h-8 shrink-0 items-center gap-2.5 rounded-full px-2.5 text-[13px] font-medium",
  },
  /** Behind the open page's entry. Fainter on the light theme, where the darker label does the work. */
  selected: "bg-active light:bg-foreground/[0.055]",
  icon: "size-4 shrink-0",
  heading: "px-2.5 pb-1 text-[11px] font-medium text-subtle-foreground",
  /** Who is signed in, at the foot: the mark, the name and the line under it. */
  mark: "size-7 text-[11px]",
  name: "block truncate text-[13px] font-medium leading-4 text-foreground",
  under: "text-[11px] leading-[15px] text-subtle-foreground",
} as const;
