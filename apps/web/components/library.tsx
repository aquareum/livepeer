"use client";

import type { MediaItem, Offering } from "@livepeer/api-client";
import { LibraryScreen } from "@livepeer/user-app";
import { useRouter } from "next/navigation";

import { createConversationAction, deleteMediaAction, searchMediaAction } from "@/lib/actions";

import { resultReporting } from "./reporting";

export function Library({ items, actions, reportTo }: { items: MediaItem[]; actions: Offering[]; reportTo: string | null }) {
  const router = useRouter();
  return (
    <LibraryScreen
      initialItems={items}
      mediaActions={actions}
      search={searchMediaAction}
      remove={deleteMediaAction}
      onOpenInStudio={(item) => router.push(`/studio/create/${item.kind}?prompt=${encodeURIComponent(item.prompt ?? item.description)}`)}
      onUseInChat={async (item) => {
        const conversation = await createConversationAction({
          text: `Summarise “${item.title}” from my library and list the key moments with timestamps.`,
          app: null,
          aspect: item.aspect,
          duration_seconds: item.duration_seconds ?? 5,
        });
        router.push(`/studio/chat/${conversation.id}`);
      }}
      {...(reportTo === null ? {} : { reporting: resultReporting(reportTo) })}
      onRunAction={(_item, app) => router.push(`/developers/playground?model=${app}`)}
    />
  );
}
