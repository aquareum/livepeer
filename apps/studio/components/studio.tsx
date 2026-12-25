"use client";

import type { AppModel, Offering } from "@livepeer/api-client/types";
import { StudioScreen, type ComposerDefaults, type Medium } from "@livepeer/user-app";
import { useRouter } from "next/navigation";

import { cancelGenerationAction, createGenerationAction, getGenerationAction, listMediaAction, listOpenGenerationsAction, quoteGenerationAction } from "@/lib/actions";
import { signInHref } from "@/lib/paths";
import { uploadFile } from "@/lib/upload";

import { resultReporting } from "./reporting";

export function Studio({ medium, offerings, withdrawn, models, initialPrompt, signedIn, instanceName, defaults, characters }: { medium: Medium; offerings: Offering[]; withdrawn: string[]; models: AppModel[]; initialPrompt: string; signedIn: boolean; instanceName: string; defaults: ComposerDefaults; characters: boolean }) {
  const router = useRouter();
  return (
    <StudioScreen
      key={medium}
      {...(signedIn ? { inputs: { loadLibrary: listMediaAction, upload: uploadFile } } : { signInHref: signInHref(`/studio/create/${medium}`) })}
      medium={medium}
      onTabChange={(next) => router.push(`/studio/create/${next}`)}
      offerings={offerings}
      withdrawn={withdrawn}
      models={models}
      initialPrompt={initialPrompt}
      defaults={defaults}
      characters={characters}
      quote={quoteGenerationAction}
      createGeneration={createGenerationAction}
      getGeneration={getGenerationAction}
      cancelGeneration={cancelGenerationAction}
      {...(signedIn ? { listOpenGenerations: listOpenGenerationsAction, reporting: resultReporting(instanceName) } : {})}
    />
  );
}
