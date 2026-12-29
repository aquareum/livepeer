"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { gatewayAnswersAction } from "@/lib/gateway/actions";

export type Trouble = "gone" | "back" | null;

/** How long to wait before asking again, a little longer each time. */
const AGAIN_MS = [2_000, 3_000, 5_000, 8_000, 15_000];
/** How long "is back" is said. */
const BACK_MS = 4_000;
/** Someone who comes back to the tab may find it has gone. Asked at most this often. */
const GLANCE_MS = 60_000;

/** Null when Studio itself couldn't be asked, which says nothing about the gateway. */
const answers = (): Promise<boolean | null> => gatewayAnswersAction().catch(() => null);

/**
 * Whether the gateway in use answers. It is asked when something fails and when someone returns to the tab, and then
 * until it does, so they never have to.
 */
export function useTrouble(on: boolean, gone = false): { trouble: Trouble; suspect: () => void } {
  const router = useRouter();
  const [trouble, setTrouble] = useState<Trouble>(gone ? "gone" : null);
  const glanced = useRef(0);

  const suspect = useCallback(() => {
    if (on) void answers().then((there) => there === false && setTrouble("gone"));
  }, [on]);

  useEffect(() => {
    if (!on) return;
    glanced.current = Date.now();
    const glance = () => {
      if (document.visibilityState !== "visible" || Date.now() - glanced.current < GLANCE_MS) return;
      glanced.current = Date.now();
      suspect();
    };
    document.addEventListener("visibilitychange", glance);
    return () => document.removeEventListener("visibilitychange", glance);
  }, [on, suspect]);

  useEffect(() => {
    if (trouble === null) return;
    if (trouble === "back") {
      const said = setTimeout(() => setTrouble(null), BACK_MS);
      return () => clearTimeout(said);
    }
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const ask = (turn: number) => {
      timer = setTimeout(async () => {
        const there = await answers();
        if (left) return;
        if (!there) return ask(turn + 1);
        setTrouble("back");
        router.refresh();
      }, AGAIN_MS[Math.min(turn, AGAIN_MS.length - 1)]);
    };
    ask(0);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [trouble, router]);

  return { trouble, suspect };
}
