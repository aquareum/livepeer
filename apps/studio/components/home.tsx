"use client";

import type { AgentModel, CharacterCast, Offering, PromptStarter, SignInMethodName } from "@livepeer/api-client/types";
import { HomeScreen, browserMemories, messageFrom, recall, useSignInDoor, type ComposerDefaults, type MemoryChoices } from "@livepeer/user-app";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { embedTextsAction, listCastableCharactersAction, listMediaAction, quoteGenerationAction } from "@/lib/actions";
import { STUDIO_SKY } from "@/lib/brand";
import { keepDraft, takeDraft, type Draft } from "@/lib/draft";
import { signInHref } from "@/lib/paths";
import { uploadFile } from "@/lib/upload";

import { useConversations } from "./conversations";
import { useGateway } from "./gateway/context";
import { instead } from "./gateway/gone";
import { SignInQuestion } from "./gateway/sign-in-question";

export interface HomeProps {
  starters: PromptStarter[];
  offerings: Offering[];
  agentModels: AgentModel[];
  chatUnavailable: boolean;
  signedIn: boolean;
  /** How someone who isn't can be, on the gateway Studio is on. */
  signIn: { gateway: { url: string; name: string }; methods: SignInMethodName[]; any: boolean; setUpFrom: string | null };
  /** The page to open once they are, for someone who asked to sign in there. They are asked at once. */
  signInFor: string | null;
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

/** Whether what someone sent before they signed in can be made without asking them again: the arrow was pressed, and what they have covers it. */
async function sendsItself({ value, pressed }: { value: Draft; pressed: boolean }, offerings: ReadonlyArray<Offering>): Promise<boolean> {
  const app = value.app ?? offerings.find(({ app: name }) => name === "text-to-video")?.app;
  if (!pressed || !app) return false;
  const quote = await quoteGenerationAction({ kind: "video", app, prompt: value.prompt, aspect: value.aspect, duration_seconds: value.durationSeconds, resolution: null });
  return quote !== null && "affordable" in quote && quote.affordable;
}

export function Home({ signedIn, signIn, signInFor, characters, deviceAccount, memory, backdrop, ...props }: HomeProps) {
  const router = useRouter();
  const pathname = usePathname();
  const { start } = useConversations();
  const gateway = useGateway();
  const door = useSignInDoor();
  const { offerings } = props;
  const [brought, setBrought] = useState<{ value: Draft; send: boolean } | null>(null);
  useEffect(() => {
    const draft = takeDraft();
    if (!draft) return;
    if (!signedIn) return setBrought({ value: draft.value, send: false });
    void sendsItself(draft, offerings).then((send) => setBrought({ value: draft.value, send }), () => setBrought({ value: draft.value, send: false }));
    // Once, for the page they came back to.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const ask = door?.ask;
  const behind = gateway ? STUDIO_SKY.image : (backdrop.image ?? backdrop.poster);
  useEffect(() => {
    if (signInFor === null) return;
    // Taken out of the address, so that opening the page again doesn't ask again.
    window.history.replaceState(null, "", pathname);
    if (!signedIn) ask?.("enter");
  }, [signInFor, signedIn, ask, pathname]);
  return (
    <HomeScreen
      {...props}
      {...(signedIn
        ? { loadLibrary: listMediaAction, upload: uploadFile }
        : { guest: { signIn: () => window.location.assign(signInHref("/studio")), characters, question: <SignInQuestion {...signIn} next={door?.asking === "send" ? "/studio" : (signInFor ?? "/studio")} sky={behind ? { image: behind, tint: gateway?.color ?? null } : null} /> } })}
      backdrop={gateway ? { ...STUDIO_SKY, tint: gateway.color } : backdrop}
      keep={keepDraft}
      brought={brought}
      trouble={gateway?.trouble ? { name: gateway.name, state: gateway.trouble, instead } : null}
      {...(signedIn && characters ? { loadCharacters: listCastableCharactersAction } : {})}
      onSubmit={async (value) => {
        // A guest can write a request; sending it is where they sign in.
        if (!signedIn) {
          window.location.assign(signInHref("/studio"));
          return;
        }
        // What this device remembers that fits the message goes with it. A device that can't read its memories sends none.
        const memories = deviceAccount && memory.use ? await recall(browserMemories, deviceAccount, value.prompt, { embedTexts: embedTextsAction }).catch(() => []) : [];
        const conversation = await start({ ...messageFrom(value), ...(memories.length > 0 ? { memories } : {}) }).catch((cause: unknown) => {
          gateway?.suspect();
          throw cause;
        });
        // Which memories went with the first reply is noted on this device, the only place it is kept.
        const reply = conversation.messages.findLast((message) => message.role === "agent");
        if (deviceAccount && reply) await browserMemories.markSent(deviceAccount, conversation.id, reply.id, memories).catch(() => undefined);
        router.push(`/studio/chat/${conversation.id}`);
      }}
    />
  );
}
