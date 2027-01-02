"use client";

import type { MediaItem, Offering } from "@livepeer/api-client/types";
import { LibraryScreen } from "@livepeer/user-app";
import { useRouter } from "next/navigation";
import { useRef } from "react";

import { deleteMediaAction, searchMediaAction, shareMediaAction } from "@/lib/actions";

import { useConversations } from "./conversations";
import { noteCopy, useCopy } from "./page-copies";
import { resultReporting } from "./reporting";

export function Library({ items, openOn, actions, reportTo }: { items: MediaItem[]; openOn: string | null; actions: Offering[]; reportTo: string | null }) {
  const router = useRouter();
  const { start } = useConversations();
  const { latest, again } = useCopy(items);
  const shown = useRef(latest);
  const note = (now: MediaItem[]) => {
    shown.current = now;
    noteCopy(items, now);
  };
  return (
    <LibraryScreen
      initialItems={latest}
      // A guest has nothing to be behind on.
      behind={again && reportTo !== null}
      openOn={openOn}
      mediaActions={actions}
      search={async (filter) => {
        const found = await searchMediaAction(filter);
        if (!filter.query.trim() && !filter.kind) note(found);
        return found;
      }}
      remove={async (id) => {
        const gone = await deleteMediaAction(id);
        if (gone) note(shown.current.filter((item) => item.id !== id));
        return gone;
      }}
      share={async (id, shared) => {
        const done = await shareMediaAction(id, shared);
        if (done) note(shown.current.map((item) => (item.id === id ? { ...item, shared } : item)));
        return done;
      }}
      onOpenInStudio={(item) => router.push(`/studio/create/${item.kind}?prompt=${encodeURIComponent(item.prompt ?? item.description)}`)}
      onUseInChat={async (item) => {
        const conversation = await start({
          text: `Summarise “${item.title}” from my library and list the key moments with timestamps.`,
          app: null,
          aspect: item.aspect,
          duration_seconds: item.duration_seconds ?? 5,
        });
        router.push(`/studio/chat/${conversation.id}`);
      }}
      {...(reportTo === null ? {} : { reporting: resultReporting(reportTo) })}
      onRunAction={(_item, app) => router.push(`/studio/api/playground?model=${encodeURIComponent(app)}`)}
    />
  );
}
