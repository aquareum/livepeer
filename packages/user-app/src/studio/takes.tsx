"use client";

import type { Generation } from "@livepeer/api-client/types";
import { SurfacePart, cn } from "@livepeer/ui";

import { MediaStill } from "../media/media-still";
import type { Shape } from "./mediums";

const TAKE: Record<Shape, string> = { "16:9": "aspect-video", "9:16": "aspect-[9/16]", "1:1": "aspect-square" };

/** A shot as it was first made and as it was after each change, to go back to any of them. */
export function Takes({ takes, current, onChoose }: { takes: ReadonlyArray<Generation>; current: string; onChoose: (shot: Generation) => void }) {
  return (
    <SurfacePart>
      <ul aria-label="Versions" className="scrollbar-none mt-3 flex justify-center gap-1.5 overflow-x-auto p-0.5">
        {takes.map((take, index) => (
          <li key={take.id} className="shrink-0">
            <button type="button" onClick={() => take.id !== current && onChoose(take)} aria-current={take.id === current ? "true" : undefined} aria-label={index === 0 ? "The first version" : `Version ${index + 1}: ${take.request.prompt}`} className={cn("relative block h-11 overflow-hidden rounded-lg bg-muted outline-none transition-[opacity,transform] duration-200 ease-out-expo focus-visible:ring-2 focus-visible:ring-ring active:scale-[0.96]", TAKE[take.request.aspect], take.id === current ? "ring-2 ring-foreground" : "opacity-60 hover:opacity-100")}>
              <MediaStill image={take.image} video={take.video} artwork={take.artwork} still eager />
            </button>
          </li>
        ))}
      </ul>
    </SurfacePart>
  );
}
