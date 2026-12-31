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
 * Create's bar: its title, and the media tabs over the middle of the page. Video leads; Live is the last tab. A medium the instance doesn't offer is
 * hidden. A character is made elsewhere, so there is a way there for someone who looks for it here.
 */
export function StudioHeader({ current, onChange, hidden = [], characters = false }: { current: StudioTab; onChange: (tab: StudioTab) => void; hidden?: ReadonlyArray<StudioTab>; characters?: boolean }) {
  const Link = useLink();
  const tabs = <Segmented label="Media type" options={TABS.filter((tab) => !hidden.includes(tab.value))} value={current} onValueChange={onChange} className="max-sm:[&>button]:px-3 sm:-mr-1.5 md:mr-0 md:gap-1 md:[&>button]:h-8 md:[&>button]:px-3 md:[&>button]:text-caption" />;
  return (
    <header className="grid h-14 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-4 sm:gap-3 md:sticky md:top-0 md:z-20 md:mb-5 md:h-(--page-bar) md:border-b md:border-hairline md:bg-panel md:px-8">
      <h1 className="text-foreground max-md:page-title max-sm:sr-only md:bar-title">Create</h1>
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
