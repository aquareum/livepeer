"use client";

import type { AgentModel, AppModel, Conversation, Generation, Offering } from "@livepeer/api-client";
import { Button, EmptyState } from "@livepeer/ui";
import { ChatScreen, mergeConversation, readChat, type ComposerDefaults } from "@livepeer/user-app";
import { MessageSquareDashed } from "lucide-react";
import NextLink from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { cancelGenerationAction, getConversationAction, getGenerationAction, listCastableCharactersAction, listMediaAction, sendMessageAction } from "@/lib/actions";
import { uploadFile } from "@/lib/upload";

interface ChatProps {
  offerings: Offering[];
  agentModels: AgentModel[];
  chatUnavailable: boolean;
  models: AppModel[];
  characters: boolean;
  /** Whose conversations on this device this one belongs with. */
  deviceAccount: string;
  /** Whether the instance keeps conversations (`privacy.retainChats`), which changes why one can be missing. */
  instanceKeepsChats: boolean;
  /** The shape and length the composer starts at, and what Enter does. */
  defaults: ComposerDefaults;
}

function Screen({ conversation, generations, offerings, agentModels, chatUnavailable, models, characters, deviceAccount, defaults }: Omit<ChatProps, "instanceKeepsChats"> & { conversation: Conversation; generations?: Record<string, Generation> }) {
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
      {...(generations ? { initialGenerations: generations } : {})}
      {...(characters ? { loadCharacters: listCastableCharactersAction } : {})}
      onOpenMoment={(moment) =>
        router.push(`/studio/video?prompt=${encodeURIComponent(`Extend the moment “${moment.label}”, keeping the same subject and light`)}`)
      }
      onOpenInStudio={(generation) =>
        router.push(`/studio/video?prompt=${encodeURIComponent(generation.request.prompt)}`)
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
export function Chat({ id, conversation, instanceKeepsChats, ...props }: ChatProps & { id: string; conversation: Conversation | null }) {
  const [kept, setKept] = useState<Awaited<ReturnType<typeof readChat>> | undefined>(undefined);
  useEffect(() => {
    let current = true;
    void readChat(props.deviceAccount, id).then((found) => current && setKept(found));
    return () => {
      current = false;
    };
  }, [id, props.deviceAccount]);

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
          title={instanceKeepsChats ? "This conversation isn't here" : "This conversation isn't on this device"}
          body={instanceKeepsChats ? "It may have been deleted, or it belongs to another account you use. Start a new one, or switch accounts." : "Conversations are kept on the device they were had on. Open it there, or start a new one."}
          action={<Button asChild><NextLink href="/">New conversation</NextLink></Button>}
        />
      </div>
    </div>
  );
}
