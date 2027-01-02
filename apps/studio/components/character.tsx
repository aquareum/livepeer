"use client";

import type { Character, CharacterInput } from "@livepeer/api-client/types";
import { CallScreen, CharacterForm, CharacterScreen } from "@livepeer/user-app";
import { useRouter } from "next/navigation";

import { blockCharacterAction, createCharacterAction, deleteCharacterAction, endCallAction, reportCharacterAction, listMediaAction, startCallAction, updateCharacterAction } from "@/lib/actions";
import { signInHref } from "@/lib/paths";
import { uploadFile } from "@/lib/upload";

import { useConversations } from "./conversations";
import { useSpending } from "./spending";

export function CharacterDetail({ character, castable, signedIn, instanceName }: { character: Character; /** Create can start a shot from a picture. */ castable: boolean; signedIn: boolean; instanceName: string }) {
  const router = useRouter();
  const { start } = useConversations();
  return (
    <CharacterScreen
      character={character}
      moderation={{
        instanceName,
        signInHref: signedIn ? undefined : signInHref(`/studio/characters/${character.slug}`),
        report: (reason, note) => reportCharacterAction(character.slug, reason, note),
        block: async () => {
          await blockCharacterAction(character.slug);
          router.push("/studio/characters");
        },
      }}
      owner={{
        editHref: `/studio/characters/${character.slug}/edit`,
        remove: async () => {
          await deleteCharacterAction(character.slug);
          router.push("/studio/characters");
        },
      }}
      callHref={`/studio/characters/${character.slug}/call`}
      {...(castable && character.image ? { castHref: `/studio/create/video?cast=${encodeURIComponent(character.slug)}` } : {})}
      videoHref={`/studio?with=${encodeURIComponent(character.slug)}`}
      onStartChat={async (message) => {
        const conversation = await start({ text: message, app: null, aspect: "16:9", duration_seconds: 5 });
        router.push(`/studio/chat/${conversation.id}`);
      }}
    />
  );
}

/** Where a character's pictures come from: this device, kept out of the library, or the library. */
const PICTURES = { loadLibrary: () => listMediaAction(), upload: (file: File) => uploadFile(file, "character") };

export function NewCharacter({ matureAllowed }: { matureAllowed: boolean }) {
  const router = useRouter();
  return (
    <CharacterForm
      matureAllowed={matureAllowed}
      pictures={PICTURES}
      onSave={async (input: CharacterInput) => {
        const made = await createCharacterAction(input);
        if ("refused" in made) return made.refused;
        router.push(`/studio/characters/${made.character.slug}`);
        return undefined;
      }}
    />
  );
}

export function EditCharacter({ character, matureAllowed }: { character: Character; matureAllowed: boolean }) {
  const router = useRouter();
  const page = `/studio/characters/${character.slug}`;
  return (
    <CharacterForm
      matureAllowed={matureAllowed || character.mature}
      editing={{ name: character.name, tagline: character.tagline, description: character.description, greeting: character.greeting, look: character.look, visibility: character.visibility, shared: character.shared ?? false, mature: character.mature, pictures: character.pictures }}
      pictures={PICTURES}
      cancelHref={page}
      onSave={async (input: CharacterInput) => {
        const changed = await updateCharacterAction(character.slug, input);
        if ("refused" in changed) return changed.refused;
        router.push(page);
        router.refresh();
        return undefined;
      }}
    />
  );
}

export function CharacterCallView({ character, mode }: { character: Character; mode: "voice" | "video" }) {
  const router = useRouter();
  const spend = useSpending();
  return <CallScreen character={character} mode={mode} start={spend(startCallAction)} end={endCallAction} onLeave={() => router.push(`/studio/characters/${character.slug}`)} />;
}
