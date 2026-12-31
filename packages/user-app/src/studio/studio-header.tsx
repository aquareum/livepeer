"use client";

import { Segmented } from "@livepeer/ui";
import { Plus, Radio } from "lucide-react";

import { useLink } from "../shell/link";
import { MEDIUMS, MEDIUM_ORDER, type Medium } from "./mediums";

export type StudioTab = Medium | "live";

const TABS = [
  ...MEDIUM_ORDER.map((value) => {
    const Icon = MEDIUMS[value].icon;
    return { value: value as StudioTab, label: MEDIUMS[value].label, icon: <Icon /> };
  }),
  { value: "live" as StudioTab, label: "Live", icon: <Radio /> },
];

/**
 * Create's title and its media tabs. Video leads; Live is the last tab. A medium the instance doesn't offer is
 * hidden. A character is made elsewhere, so there is a way there for someone who looks for it here.
 */
export function StudioHeader({ current, onChange, hidden = [], characters = false, column = false }: { current: StudioTab; onChange: (tab: StudioTab) => void; hidden?: ReadonlyArray<StudioTab>; characters?: boolean; /** Set over one column, flush with both its edges, where the page is one. */ column?: boolean }) {
  const Link = useLink();
  const tabs = <Segmented label="Media type" options={TABS.filter((tab) => !hidden.includes(tab.value))} value={current} onValueChange={onChange} className="max-sm:[&>button]:px-3 sm:-mr-1.5" />;
  if (column) {
    return (
      <header className="mx-auto flex h-14 w-full max-w-[768px] shrink-0 items-center justify-center px-4 sm:justify-between md:mb-3 md:mt-1 md:h-16 md:px-6">
        <h1 className="page-title text-foreground max-sm:sr-only">Create</h1>
        {tabs}
      </header>
    );
  }
  return (
    <header className="grid h-16 shrink-0 md:mt-1 grid-cols-[1fr_auto_1fr] items-center px-4 sm:gap-3 md:px-6">
      <h1 className="page-title hidden text-foreground sm:block">Create</h1>
      <span className="sm:hidden" />
      {tabs}
      {characters ? (
        <Link href="/studio/characters/new" className="hidden items-center gap-1.5 justify-self-end rounded-full text-caption text-muted-foreground outline-none transition-colors duration-150 hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring lg:inline-flex">
          <Plus className="size-3.5" aria-hidden />
          New character
        </Link>
      ) : <span />}
    </header>
  );
}
