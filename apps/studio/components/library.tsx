"use client";

import type { MediaItem } from "@livepeer/api-client/types";
import { LibraryScreen } from "@livepeer/user-app/library";

import { askAbout, deleteItem, reportItem, searchLibrary } from "@/app/actions";

/** The library screen, with what it does wired to the public API. Create and Chat are still the instance's own pages. */
export function Library({ items, instanceName, studio }: { items: MediaItem[]; instanceName: string; studio: string }) {
  return (
    <LibraryScreen
      initialItems={items}
      mediaActions={[]}
      search={searchLibrary}
      remove={deleteItem}
      onOpenInStudio={(item) => window.location.assign(`${studio}/create/${item.kind}?prompt=${encodeURIComponent(item.prompt ?? item.description)}`)}
      onUseInChat={async ({ id, title, aspect, duration_seconds }) => window.location.assign(`${studio}/chat/${encodeURIComponent(await askAbout({ id, title, aspect, duration_seconds }))}`)}
      onRunAction={() => undefined}
      reporting={{ instanceName, report: reportItem }}
    />
  );
}
