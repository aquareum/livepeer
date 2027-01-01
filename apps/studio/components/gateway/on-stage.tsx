"use client";

import { BrandProduct, BrandWordmark, type Brand } from "@livepeer/ui";
import { HomeBackdrop } from "@livepeer/user-app";
import Link from "next/link";
import type { ReactNode } from "react";

import { STUDIO_BRAND, STUDIO_STAGE } from "@/lib/brand";

export interface OnStageProps {
  tint?: string | null;
  /** Whose name is at the top: Studio's own unless the instance has another. Null when that couldn't be read, and there is none. */
  brand?: Brand | null;
  /** Whether that name is Livepeer's own. */
  house?: boolean;
  children: ReactNode;
}

/** A page with no shell round it, for someone who isn't in yet: the name, an empty set, and what is asked in the middle. */
export function OnStage({ tint = null, brand = STUDIO_BRAND, house = true, children }: OnStageProps) {
  return (
    <div data-house={house || undefined} className="relative flex min-h-dvh flex-col overflow-hidden bg-panel text-foreground">
      <HomeBackdrop {...STUDIO_STAGE} tint={tint} />
      <header className="relative z-10 mt-(--window-bar) flex h-16 items-center px-4 md:px-5">
        {brand ? (
          <Link href="/studio" aria-label={`${brand.name}${house ? " Studio" : ""} home`} className="inline-flex h-10 items-center gap-[7px] rounded-full">
            <BrandWordmark brand={brand} className="h-3 w-auto shrink-0" />
            {house ? <BrandProduct label="Studio" /> : null}
          </Link>
        ) : null}
      </header>
      {children}
    </div>
  );
}
