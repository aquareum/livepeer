import type { ReactNode } from "react";

/** A list, newest first, taken apart into the days it was on. */
export function byDay<T>(items: ReadonlyArray<T>, dayOf: (item: T) => string): Array<[day: string, items: T[]]> {
  const days = new Map<string, T[]>();
  for (const item of items) days.set(dayOf(item), [...(days.get(dayOf(item)) ?? []), item]);
  return [...days];
}

/** The day above its card. It stays at the top while its day is read, so it covers the lines that pass under it. */
export function DayHeading({ day, children }: { day: string; children?: ReactNode }) {
  return (
    <div className="sticky top-0 z-10 md:top-(--page-bar) flex items-baseline border-x border-transparent bg-panel py-2 pl-4">
      <h2 className="min-w-0 flex-1 font-medium text-foreground">{day}</h2>
      {children}
    </div>
  );
}
