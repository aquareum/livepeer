"use client";

import type { AgentModel, CharacterCast, Offering, PromptStarter } from "@livepeer/api-client/types";
import { HomeScreen, browserMemories, messageFrom, recall, type ComposerDefaults, type MemoryChoices } from "@livepeer/user-app";
import { useRouter } from "next/navigation";

import { embedTextsAction, listCastableCharactersAction, listMediaAction } from "@/lib/actions";
import { signInHref } from "@/lib/paths";
import { uploadFile } from "@/lib/upload";

import { useConversations } from "./conversations";

export interface HomeProps {
  starters: PromptStarter[];
  offerings: Offering[];
  agentModels: AgentModel[];
  chatUnavailable: boolean;
  signedIn: boolean;
  /** Whether agents can connect to the instance. */
  connect: boolean;
  /** Whether the instance has characters switched on. */
  characters: boolean;
  /** A character put on screen from their page. */
  cast: CharacterCast | null;
  /** The shape and length the composer starts at, and what Enter does. */
  defaults: ComposerDefaults;
  backdrop: { video: string | null; poster: string | null; image: string | null; aurora: boolean };
  /** Whose memories on this device a first message is sent with. Null for a guest. */
  deviceAccount: string | null;
  /** Whether this device remembers across conversations. */
  memory: MemoryChoices;
}

export function Home({ signedIn, characters, deviceAccount, memory, ...props }: HomeProps) {
  const router = useRouter();
  const { start } = useConversations();
  return (
    <HomeScreen
      {...props}
      {...(signedIn ? { loadLibrary: listMediaAction, upload: uploadFile } : { guest: { signIn: () => window.location.assign(signInHref("/studio")), characters } })}
      {...(signedIn && characters ? { loadCharacters: listCastableCharactersAction } : {})}
      onSubmit={async (value) => {
        // A guest can write a request; sending it is where they sign in.
        if (!signedIn) {
          window.location.assign(signInHref("/studio"));
          return;
        }
        // What this device remembers that fits the message goes with it. A device that can't read its memories sends none.
        const memories = deviceAccount && memory.use ? await recall(browserMemories, deviceAccount, value.prompt, { embedTexts: embedTextsAction }).catch(() => []) : [];
        const conversation = await start({ ...messageFrom(value), ...(memories.length > 0 ? { memories } : {}) });
        // Which memories went with the first reply is noted on this device, the only place it is kept.
        const reply = conversation.messages.findLast((message) => message.role === "agent");
        if (deviceAccount && reply) await browserMemories.markSent(deviceAccount, conversation.id, reply.id, memories).catch(() => undefined);
        router.push(`/studio/chat/${conversation.id}`);
      }}
    />
  );
}
