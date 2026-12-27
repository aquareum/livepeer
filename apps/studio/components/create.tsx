"use client";

import type { CharacterCast } from "@livepeer/api-client/types";
import { MEDIUM_ORDER, StudioHeader, isMedium, type StudioTab } from "@livepeer/user-app";
import { studioModes } from "@livepeer/user-app/studio-mediums";
import { usePathname } from "next/navigation";
import { Suspense, useState } from "react";

import { Live, useLiveChanges, type LiveReads } from "./live";
import { Studio, type StudioProps } from "./studio";

export interface CreateProps extends Omit<StudioProps, "medium" | "onTabChange"> {
  /** The tab the page was opened on, which what it was opened with is for. */
  openedOn: StudioTab;
  live: Promise<LiveReads>;
  characters: boolean;
}

const NOTHING: { initialPrompt: string; cast: CharacterCast | null } = { initialPrompt: "", cast: null };

/** The tab an address is of, or null for any other page's. */
function tabAt(pathname: string): StudioTab | null {
  const tab = pathname.split("/")[3] ?? "";
  return tab === "live" || isMedium(tab) ? tab : null;
}

/**
 * Create, and every tab of it. A tab opens in the browser alone: its address changes, so that a reload, a link and the
 * back button all still work, and the server is asked for nothing.
 */
export function Create({ openedOn, live, characters, ...props }: CreateProps) {
  const tab = tabAt(usePathname()) ?? openedOn;
  // The words or the character someone came with are for the tab they came to, until they open another.
  const [moved, setMoved] = useState(false);
  const changes = useLiveChanges();
  const open = (next: StudioTab) => {
    setMoved(true);
    window.history.pushState(null, "", `/studio/create/${next}`);
  };
  if (tab !== "live") return <Studio {...props} {...(moved ? NOTHING : {})} medium={tab} onTabChange={open} />;
  const hidden = MEDIUM_ORDER.filter((entry) => studioModes(entry, props.withdrawn).length === 0);
  const header = <StudioHeader current="live" characters={characters} hidden={hidden} onChange={open} />;
  return (
    <Suspense fallback={<div aria-busy="true" className="flex min-h-0 flex-1 flex-col">{header}</div>}>
      <Live header={header} reads={live} changes={changes} />
    </Suspense>
  );
}
