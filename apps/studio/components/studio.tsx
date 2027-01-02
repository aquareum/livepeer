"use client";

import type { AppModel, CharacterCast, Offering } from "@livepeer/api-client/types";
import { StudioScreen, type ComposerDefaults, type Medium, type StudioTab } from "@livepeer/user-app";

import { cancelGenerationAction, createGenerationAction, listMediaAction, listOpenGenerationsAction, quoteGenerationAction } from "@/lib/actions";
import { signInHref } from "@/lib/paths";
import { uploadFile } from "@/lib/upload";

import { resultReporting } from "./reporting";
import { useSpending } from "./spending";

export interface StudioProps {
  medium: Medium;
  onTabChange: (tab: StudioTab) => void;
  offerings: Offering[];
  withdrawn: string[];
  models: AppModel[];
  initialPrompt: string;
  cast: CharacterCast | null;
  signedIn: boolean;
  instanceName: string;
  defaults: ComposerDefaults;
}

export function Studio({ medium, onTabChange, offerings, withdrawn, models, initialPrompt, cast, signedIn, instanceName, defaults }: StudioProps) {
  const spend = useSpending();
  return (
    <StudioScreen
      key={medium}
      {...(signedIn ? { inputs: { loadLibrary: listMediaAction, upload: uploadFile } } : { signInHref: signInHref(`/studio/create/${medium}`) })}
      medium={medium}
      onTabChange={onTabChange}
      offerings={offerings}
      withdrawn={withdrawn}
      models={models}
      initialPrompt={initialPrompt}
      {...(cast ? { cast } : {})}
      defaults={defaults}
      quote={quoteGenerationAction}
      createGeneration={spend(createGenerationAction)}
      cancelGeneration={cancelGenerationAction}
      {...(signedIn ? { listOpenGenerations: listOpenGenerationsAction, reporting: resultReporting(instanceName) } : {})}
    />
  );
}
