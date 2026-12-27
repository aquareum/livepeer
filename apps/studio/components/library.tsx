"use client";

import type { MediaItem, Offering } from "@livepeer/api-client/types";
import { LibraryScreen } from "@livepeer/user-app";
import { useRouter } from "next/navigation";

import { deleteMediaAction, searchMediaAction } from "@/lib/actions";

import { useConversations } from "./conversations";
import { resultReporting } from "./reporting";

export function Library({ items, openOn, actions, reportTo, instanceUrl }: { items: MediaItem[]; openOn: string | null; actions: Offering[]; reportTo: string | null; instanceUrl: string }) {
  const router = useRouter();
  const { start } = useConversations();
  return (
    <LibraryScreen
      initialItems={items}
      openOn={openOn}
      mediaActions={actions}
      search={searchMediaAction}
      remove={deleteMediaAction}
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
      onRunAction={(_item, app) => window.location.assign(`${instanceUrl}/developers/playground?model=${encodeURIComponent(app)}`)}
    />
  );
}
