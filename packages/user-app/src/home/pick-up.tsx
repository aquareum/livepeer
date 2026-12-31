"use client";

import { useEffect, useState } from "react";

import { lastMade, type LastMade } from "../chat/device-chats";
import { MediaStill } from "../media/media-still";
import { useLink } from "../shell/link";

const NOUN = { video: ["shot", "shots"], image: ["picture", "pictures"], audio: ["sound", "sounds"] } as const;

/** "4 shots", "1 picture": what a conversation has made of the kind it made last. */
export function countOf({ kind, count }: Pick<LastMade, "kind" | "count">): string {
  return `${count} ${NOUN[kind][count === 1 ? 0 : 1]}`;
}

/**
 * The way back into the last conversation that made something, under the starting points. It is read from this device
 * once the page is there and takes no room of its own, so nothing moves for it.
 */
export function PickUp({ account }: { account: string }) {
  const Link = useLink();
  const [last, setLast] = useState<LastMade | null>(null);
  useEffect(() => {
    let gone = false;
    void lastMade(account).then((found) => {
      if (!gone) setLast(found);
    });
    return () => {
      gone = true;
    };
  }, [account]);
  if (!last) return null;
  return (
    <Link href={`/studio/chat/${last.id}`} className="group absolute left-1/2 top-full mt-5 flex w-max max-w-full -translate-x-1/2 animate-[fade-in_360ms_var(--ease-out-expo)] items-center gap-3.5 rounded-field bg-panel p-1.5 pr-4 text-left transition-colors duration-200 hover:bg-secondary [@media(max-height:620px)]:mt-2">
      <span className="relative h-[43px] w-[76px] shrink-0 overflow-hidden rounded-tool">
        <MediaStill image={last.image} video={last.video} artwork={last.artwork} still eager />
      </span>
      <span className="min-w-0">
        <span className="block text-[15px] leading-5 text-foreground">Pick up where you left off</span>
        <span className="block truncate text-body text-muted-foreground">{last.title}, {countOf(last)}</span>
      </span>
    </Link>
  );
}
