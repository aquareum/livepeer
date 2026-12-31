"use client";

import { Badge, cn, FrameDots } from "@livepeer/ui";

export interface CharacterPreviewProps {
  name: string;
  tagline: string;
  greeting: string;
  mature: boolean;
  shared: boolean;
  /** Their portrait, once there is one. Until then the frame's dots light up as they are written. */
  image?: string | null | undefined;
  /** How much of them has been written, from 0 to 1. */
  written: number;
  className?: string;
}

/** The character being made, as others will meet them. It repeats what is in the form, so a screen reader passes over it. */
export function CharacterPreview({ name, tagline, greeting, mature, shared, image, written, className }: CharacterPreviewProps) {
  return (
    <div aria-hidden className={cn("rounded-card border border-hairline bg-card p-2", className)}>
      <div className="relative aspect-[4/5] overflow-hidden rounded-tool bg-background">
        {/* eslint-disable-next-line @next/next/no-img-element -- a plain image; the frame already reserves its size */}
        {image ? <img src={image} alt="" className="absolute inset-0 size-full object-cover" /> : <FrameDots lit={written} />}
      </div>
      <div className="px-2 pb-2 pt-3.5">
        <p className="flex items-center gap-2">
          <span className={cn("truncate text-lead font-semibold", name ? "text-foreground" : "text-subtle-foreground")}>{name || "Their name"}</span>
          {mature ? <Badge tone="warn">18+</Badge> : null}
          {shared ? null : <Badge>Private</Badge>}
        </p>
        <p className={cn("mt-0.5 break-words text-body", tagline ? "text-muted-foreground" : "text-subtle-foreground")}>{tagline || "One line about them"}</p>
        {greeting ? <p className="mt-3 line-clamp-4 break-words border-t border-hairline pt-3 text-body italic text-muted-foreground">“{greeting}”</p> : null}
      </div>
    </div>
  );
}
