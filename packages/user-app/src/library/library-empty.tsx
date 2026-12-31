"use client";

import { Button } from "@livepeer/ui";

import { Creature, useHouseBrand } from "../creature/creature";
import { FrameDots } from "../home/frame-dots";
import { useLink } from "../shell/link";

/** A library with nothing in it: one empty frame, and the agent waiting to be asked. */
export function LibraryEmpty({ title, body }: { title: string; body: string }) {
  const Link = useLink();
  const house = useHouseBrand();
  return (
    <div className="relative flex min-h-[min(560px,calc(100dvh-300px))] flex-col items-center justify-center overflow-hidden rounded-card border border-hairline bg-background px-6 py-14 text-center">
      <FrameDots strength={0.9} />
      <div data-clear className="relative flex max-w-[380px] flex-col items-center">
        {house ? <Creature mood="rest" className="text-muted-foreground" /> : null}
        <h2 className="mt-4 text-[20px] font-medium leading-7 tracking-[-0.012em] text-foreground">{title}</h2>
        <p className="mt-1.5 text-body text-muted-foreground">{body}</p>
        <div className="mt-5 flex gap-2">
          <Button asChild variant="primary"><Link href="/studio">Ask for a shot</Link></Button>
          <Button asChild><Link href="/studio/create/video">Open Create</Link></Button>
        </div>
      </div>
    </div>
  );
}
