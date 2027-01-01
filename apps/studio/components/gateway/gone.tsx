"use client";

import { BrandProduct, BrandWordmark, HouseBrandProvider } from "@livepeer/ui";
import { HomeScreen, LinkProvider } from "@livepeer/user-app";
import Link from "next/link";
import { useEffect, useState } from "react";

import { STUDIO_BRAND, STUDIO_STAGE } from "@/lib/brand";
import { keepDraft, takeDraft, type Draft } from "@/lib/draft";
import type { KeptGateway } from "@/lib/gateway/kept";

import { useTrouble } from "./trouble";

export const instead = (
  <Link href="/studio/gateway" className="inline-flex h-11 items-center rounded-full px-4 text-body text-muted-foreground transition-colors hover:text-foreground">Use another gateway</Link>
);
/** How long "is back" is said before Studio opens. */
const SAID_MS = 1_200;
const nothing = () => undefined;

/** Studio when the gateway doesn't answer at all: the lights are out, and the words are still there. It opens by itself once it can. */
export function GatewayGone({ gateway, onBack }: { gateway: KeptGateway; onBack: () => void }) {
  const { trouble } = useTrouble(true, true);
  const back = trouble === "back";
  useEffect(() => {
    if (!back) return;
    const opening = setTimeout(onBack, SAID_MS);
    return () => clearTimeout(opening);
    // Once, when it answers.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [back]);
  const [brought, setBrought] = useState<{ value: Draft; send: false } | null>(null);
  useEffect(() => {
    const draft = takeDraft();
    if (draft) setBrought({ value: draft.value, send: false });
  }, []);
  return (
    <div className="flex h-dvh flex-col pt-(--window-bar) bg-background text-foreground">
      <header className="absolute left-4 top-[calc(16px+var(--window-bar))] z-10 flex h-8 items-center gap-[7px] md:left-5">
        <BrandWordmark brand={STUDIO_BRAND} className="h-3 w-auto shrink-0" />
        <BrandProduct label="Studio" />
      </header>
      <LinkProvider Link={Link}>
        <HouseBrandProvider value>
          <HomeScreen starters={[]} offerings={[]} agentModels={[]} onSubmit={nothing} keep={keepDraft} brought={brought} backdrop={{ ...STUDIO_STAGE, tint: gateway.color }} trouble={{ name: gateway.name, state: back ? "back" : "gone", instead }} />
        </HouseBrandProvider>
      </LinkProvider>
    </div>
  );
}
