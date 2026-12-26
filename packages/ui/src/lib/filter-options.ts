import type { ReactNode } from "react";

export interface SelectOption<T extends string> {
  value: T;
  label: string;
  /** Shown before the label, in the list and in the field once chosen. */
  icon?: ReactNode;
  /** Also found by this, such as an id people may know it by. */
  keywords?: string;
}

export interface SelectGroup<T extends string> {
  /** Left out for the only group in a list. */
  label?: string;
  options: ReadonlyArray<SelectOption<T>>;
}

/** The options with every word of the search somewhere in their name or keywords, without the groups left empty. */
export function filterOptions<T extends string>(groups: ReadonlyArray<SelectGroup<T>>, query: string): ReadonlyArray<SelectGroup<T>> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return groups;
  return groups
    .map((group) => ({
      ...group,
      options: group.options.filter(({ label, keywords = "" }) => {
        const text = `${label} ${keywords}`.toLowerCase();
        return words.every((word) => text.includes(word));
      }),
    }))
    .filter(({ options }) => options.length > 0);
}
