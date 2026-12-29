"use client";

import { BrandBadge, BrandWordmark } from "@livepeer/ui";
import { HomeBackdrop } from "@livepeer/user-app";
import Link from "next/link";
import type { ReactNode } from "react";

import { STUDIO_BRAND, STUDIO_SKY } from "@/lib/brand";

/** A page of a Studio for any gateway that isn't on one yet: Studio's own mark and sky, and what it asks in the middle. */
export function UnderSky({ tint = null, children }: { tint?: string | null; children: ReactNode }) {
  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden bg-panel text-foreground">
      <HomeBackdrop {...STUDIO_SKY} tint={tint} />
      <header className="relative z-10 flex h-16 items-center px-4 md:px-5">
        <Link href="/studio" aria-label="Livepeer Studio home" className="inline-flex h-10 items-center gap-2.5 rounded-full">
          <BrandWordmark brand={STUDIO_BRAND} className="h-[14px] w-auto shrink-0" />
          <BrandBadge label="Studio" />
        </Link>
      </header>
      {children}
    </div>
  );
}
