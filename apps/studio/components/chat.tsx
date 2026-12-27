"use client";

import type { AgentModel, AppModel, Conversation, Generation, Offering } from "@livepeer/api-client/types";
import { Button, EmptyState } from "@livepeer/ui";
import { ChatScreen, mergeConversation, readChat, type ComposerDefaults, type MemoryChoices } from "@livepeer/user-app";
import { MessageSquareDashed } from "lucide-react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { cancelGenerationAction, embedTextsAction, extractMemoriesAction, getConversationAction, getGenerationAction, listCastableCharactersAction, listMediaAction, sendMessageAction } from "@/lib/actions";
import { uploadFile } from "@/lib/upload";

import { useConversations } from "./conversations";
import { resultReporting } from "./reporting";

interface ChatProps {
  offerings: Offering[];
  agentModels: AgentModel[];
  chatUnavailable: boolean;
  models: AppModel[];
  characters: boolean;
  /** The instance's name, for who reads a report. Null for a guest, who can't send one. */
  reportTo: string | null;
  /** Whose conversations on this device this one belongs with. */
  deviceAccount: string;
  /** The shape and length the composer starts at, and what Enter does. */
  defaults: ComposerDefaults;
  /** Whether this device remembers across conversations, and writes new memories. */
  memory: MemoryChoices;
}

function Screen({ conversation, generations, offerings, agentModels, chatUnavailable, models, characters, reportTo, deviceAccount, defaults, memory }: ChatProps & { conversation: Conversation; generations?: Record<string, Generation> }) {
  const router = useRouter();
  return (
    <ChatScreen
      conversation={conversation}
      offerings={offerings}
      agentModels={agentModels}
      chatUnavailable={chatUnavailable}
      models={models}
      getConversation={getConversationAction}
      sendMessage={sendMessageAction}
      getGeneration={getGenerationAction}
      cancelGeneration={cancelGenerationAction}
      loadLibrary={listMediaAction}
      upload={uploadFile}
      deviceAccount={deviceAccount}
      defaults={defaults}
      memory={{ ...memory, embedTexts: embedTextsAction, extractMemories: extractMemoriesAction }}
      {...(generations ? { initialGenerations: generations } : {})}
      {...(reportTo === null ? {} : { reporting: resultReporting(reportTo) })}
      {...(characters ? { loadCharacters: listCastableCharactersAction } : {})}
      onOpenMoment={(moment) =>
        router.push(`/studio/create/video?prompt=${encodeURIComponent(`Extend the moment “${moment.label}”, keeping the same subject and light`)}`)
      }
      onOpenInStudio={(generation) =>
        router.push(`/studio/create/video?prompt=${encodeURIComponent(generation.request.prompt)}`)
      }
    />
  );
}

/**
 * A conversation, from this instance, this device, or both. The device's copy is read before anything is shown:
 * the chat saves what it shows to the device, and must never save over a fuller copy kept there. An instance
 * that carried on from a device's history knows only the words of the turns before, not their steps and results,
 * so the device's copy of those wins. One the instance no longer has opens from the device alone; sending a
 * message brings it back, with what was said so far.
 */
export function Chat({ id, conversation, ...props }: ChatProps & { id: string; conversation: Conversation | null }) {
  const { isUnopened, opened } = useConversations();
  // One just started has no copy here to wait for, so it is shown at once.
  const [kept, setKept] = useState<Awaited<ReturnType<typeof readChat>> | undefined>(() => (isUnopened(id) ? null : undefined));
  useEffect(() => {
    if (isUnopened(id)) return opened(id);
    let current = true;
    void readChat(props.deviceAccount, id).then((found) => current && setKept(found));
    return () => {
      current = false;
    };
  }, [id, props.deviceAccount, isUnopened, opened]);

  if (kept === undefined) return <div className="flex-1" aria-busy="true" />;
  if (conversation) {
    return kept ? <Screen {...props} conversation={mergeConversation(kept.conversation, conversation)} generations={kept.generations} /> : <Screen {...props} conversation={conversation} />;
  }
  if (kept) return <Screen {...props} conversation={kept.conversation} generations={kept.generations} />;
  return (
    <div className="flex flex-1 items-center justify-center px-4 py-10">
      <div className="w-full max-w-[440px]">
        <EmptyState
          icon={MessageSquareDashed}
          title="This conversation isn't here"
          body="It may have been deleted, or it belongs to another account you use. Start a new one, or switch accounts."
          action={<Button asChild><NextLink href="/studio">New conversation</NextLink></Button>}
        />
      </div>
    </div>
  );
}
