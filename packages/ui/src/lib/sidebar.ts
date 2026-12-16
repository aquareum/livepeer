/**
 * The open sidebar's sizes. The app's shell and the admin's share a frame (the width, where the wordmark and
 * the icons start, the account at the foot), so moving between them moves nothing that is in both. Their entries differ: the admin has
 * three times as many to fit and is scanned; the app has a few, beside a roomier page.
 */
export const SIDEBAR = {
  /** Between the edge and the entries, above and below. */
  inset: "px-3 py-4",
  /** The line the wordmark sits on. */
  header: "mb-2 flex h-8 shrink-0 items-center",
  /** Smaller in the admin, where it shares its line with the badge. */
  wordmark: { app: "h-[14px] w-auto shrink-0", admin: "h-[13px] w-auto shrink-0" },
  entry: {
    app: "flex h-9 shrink-0 items-center gap-2.5 rounded-full px-2.5 text-body font-medium",
    admin: "flex h-8 shrink-0 items-center gap-2.5 rounded-full px-2.5 text-[13px] font-medium",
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
