"use client";

import { EASE_OUT_EXPO, cn } from "@livepeer/ui";
import { ChevronLeft, Plus, Wrench } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { peekGatewayAction, signInAtAction, switchGatewayAction, type Peeked } from "@/lib/gateway/actions";
import { noteLeaving } from "@/lib/arrival";
import type { KeptGateway } from "@/lib/gateway/kept";
import type { GatewayRoom } from "@/lib/gateway/room";

import { GatewayMark } from "./mark";
import { Breath } from "./sign-in-question";

/** Long enough to see the new one take its place. */
const SEEN_MS = 1_000;
const MOVES = { duration: 0.56, ease: EASE_OUT_EXPO } as const;

export type Ahead = Exclude<Peeked, { problem: true }>;

export interface GatewayPanelProps {
  room: GatewayRoom;
  offline: boolean;
  /** Where its console is, for someone who may open it. */
  consoleUrl: string | null;
  /** One has answered and is being switched to. */
  onAhead: (ahead: Ahead) => void;
  back: () => void;
  close: () => void;
}

/** The gateway in use, and the others this browser knows. One that is pressed is asked first, and then takes the place at the top. */
export function GatewayPanel({ room, offline, consoleUrl, onAhead, back, close }: GatewayPanelProps) {
  const router = useRouter();
  const [first, setFirst] = useState(room.current.url);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const all: Array<KeptGateway & { signedIn: boolean }> = [{ ...room.current, signedIn: true }, ...room.others];
  const ordered = [...all.filter(({ url }) => url === first), ...all.filter(({ url }) => url !== first)];
  const moved = first !== room.current.url;

  const choose = async (one: KeptGateway & { signedIn: boolean }) => {
    setBusy(one.url);
    setFailed(null);
    const stopped = () => {
      setBusy(null);
      setFailed(one.url);
    };
    if (!one.signedIn) {
      noteLeaving("connect");
      const page = await signInAtAction({ gateway: one.url, next: "/studio" }).catch(() => null);
      return page ? window.location.assign(page) : stopped();
    }
    const peeked = await peekGatewayAction(one.url).catch(() => null);
    if (!peeked || "problem" in peeked) return stopped();
    setBusy(null);
    setFirst(one.url);
    onAhead(peeked);
    await new Promise((seen) => setTimeout(seen, SEEN_MS));
    const { switched } = await switchGatewayAction(one.url).catch(() => ({ switched: false }));
    if (!switched) {
      setFirst(room.current.url);
      return stopped();
    }
    close();
    router.push("/studio");
  };

  return (
    <MotionConfig reducedMotion="user">
      <button type="button" onClick={back} className="flex h-10 w-full items-center gap-1.5 rounded-field px-2 text-left text-body font-medium transition-colors hover:bg-hover">
        <ChevronLeft aria-hidden className="size-4 text-muted-foreground" strokeWidth={1.75} />
        Gateway
      </button>
      <ul className="relative">
        {ordered.map((one, index) => (
          <motion.li key={one.url} layout="position" transition={MOVES} className={cn("relative", index === 0 && "z-10")}>
            {index === 1 ? <p className="px-2.5 pb-1 pt-3 text-caption text-muted-foreground">Switch to</p> : null}
            <button
              type="button"
              aria-current={index === 0 ? "true" : undefined}
              aria-busy={busy === one.url}
              disabled={busy !== null || moved || index === 0}
              onClick={() => void choose(one)}
              className={cn("relative flex w-full items-center gap-3 overflow-hidden rounded-field border border-transparent px-2.5 py-2 text-left transition-[background-color,border-color,opacity] duration-400", index === 0 ? "border-hairline bg-hover" : "hover:bg-hover", busy !== null && busy !== one.url && index > 0 && "opacity-40")}
            >
              <GatewayMark gateway={one} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-body font-medium">{one.name}</span>
                <span className="block truncate text-caption text-muted-foreground">{failed === one.url ? "Isn’t answering" : new URL(one.url).host}</span>
              </span>
              {busy === one.url ? <span role="status" className="text-caption text-muted-foreground">{one.signedIn ? "Checking" : "Opening"}</span>
                : index === 0 ? <span role="status" className="text-caption text-muted-foreground">{offline && !moved ? "Offline" : "Connected"}</span>
                : one.signedIn ? null : <span className="inline-flex h-6 items-center rounded-full bg-secondary px-2.5 text-[11px] font-medium text-secondary-foreground">Sign in</span>}
              {busy === one.url ? <Breath /> : null}
            </button>
            {index === 0 && consoleUrl && !moved && !offline ? (
              <a href={consoleUrl} className="mt-0.5 flex h-9 items-center gap-2.5 rounded-field px-2.5 text-body transition-colors hover:bg-hover">
                <Wrench aria-hidden className="mx-2.5 size-4 text-muted-foreground" strokeWidth={1.75} />
                Open console
              </a>
            ) : null}
          </motion.li>
        ))}
      </ul>
      <div className="my-1 h-px bg-hairline" />
      <Link href="/studio/gateway?new=1" className="flex h-10 items-center gap-2.5 rounded-field px-2.5 text-body text-muted-foreground transition-colors hover:bg-hover hover:text-foreground">
        <Plus aria-hidden className="mx-2.5 size-4" strokeWidth={1.75} />
        Connect another gateway
      </Link>
    </MotionConfig>
  );
}
