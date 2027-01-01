"use client";

import { Button, EASE_OUT_EXPO, Popover, PopoverClose, PopoverContent, PopoverTrigger, Sheet, cn } from "@livepeer/ui";
import { MoreHorizontal, Plus, Trash2 } from "lucide-react";
import { MotionConfig, motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { noteLeaving } from "@/lib/arrival";
import { forgetGatewayAction, peekGatewayAction, signInAtAction, switchGatewayAction } from "@/lib/gateway/actions";
import type { KeptGateway } from "@/lib/gateway/kept";
import type { GatewayRoom } from "@/lib/gateway/room";

import { useGateway } from "./context";
import { GatewayMark } from "./mark";
import { Breath } from "./ways-in";

type Known = KeptGateway & { signedIn: boolean };

/** Long enough to see the new one take its place. */
const SEEN_MS = 1_000;
const LIST = "rounded-card border border-hairline bg-card";

function Row({ one, busy, failed, children }: { one: Known; busy: boolean; failed: boolean; children: ReactNode }) {
  return (
    <motion.li layoutId={one.url} transition={{ duration: 0.56, ease: EASE_OUT_EXPO }} className="relative flex min-h-[68px] items-center gap-3.5 border-hairline px-4 py-3 not-first:border-t">
      <GatewayMark gateway={one} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-body font-medium">{one.name}</span>
        <span role={failed ? "alert" : undefined} className={cn("block truncate text-caption", failed ? "text-destructive" : "text-muted-foreground")}>{failed ? "Isn’t answering" : new URL(one.url).host}</span>
      </span>
      <span className="flex shrink-0 items-center gap-1">{children}</span>
      {busy ? <Breath /> : null}
    </motion.li>
  );
}

/** The gateway in use, and the others this browser knows. One that is pressed is asked first, and then takes the place at the top. */
export function GatewaySettings({ room }: { room: GatewayRoom }) {
  const router = useRouter();
  const on = useGateway();
  const [first, setFirst] = useState(room.current.url);
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [removing, setRemoving] = useState<Known | null>(null);
  const all: Known[] = [{ ...room.current, signedIn: true }, ...room.others];
  const moved = first !== room.current.url;
  const offline = on?.trouble === "gone" && !moved;

  useEffect(() => {
    // Back from the other gateway's page with the browser's own button, which brings this page back as it was left.
    const again = (event: PageTransitionEvent) => event.persisted && setBusy(null);
    window.addEventListener("pageshow", again);
    return () => window.removeEventListener("pageshow", again);
  }, []);

  const choose = async (one: Known) => {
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
    on?.setAhead(peeked);
    await new Promise((seen) => setTimeout(seen, SEEN_MS));
    const { switched } = await switchGatewayAction(one.url).catch(() => ({ switched: false }));
    if (switched) return router.push("/studio");
    setFirst(room.current.url);
    on?.setAhead(null);
    stopped();
  };

  const remove = async (one: Known) => {
    setRemoving(null);
    setBusy(one.url);
    setFailed(null);
    await forgetGatewayAction(one.url).catch(() => undefined);
    setBusy(null);
    router.refresh();
  };

  const others = all.filter(({ url }) => url !== first);
  return (
    <MotionConfig reducedMotion="user">
      <section aria-labelledby="gateway-yours">
        <h2 id="gateway-yours" className="mb-1 text-body font-semibold">Your gateway</h2>
        <p className="mb-3 text-caption text-muted-foreground">The service your Studio account is with.</p>
        <ul className={LIST}>
          {all.filter(({ url }) => url === first).map((one) => (
            <Row key={one.url} one={one} busy={false} failed={false}>
              <span role="status" className="flex items-center gap-2 text-caption text-muted-foreground">
                <span aria-hidden className={cn("size-[7px] rounded-full", offline ? "bg-destructive" : "bg-brand-fill")} />
                {offline ? "Offline" : "Connected"}
              </span>
            </Row>
          ))}
        </ul>
      </section>

      {others.length > 0 ? (
        <section aria-labelledby="gateway-others" className="mt-8">
          <h2 id="gateway-others" className="mb-3 text-body font-semibold">Other gateways</h2>
          <ul className={LIST}>
            {others.map((one) => (
              <Row key={one.url} one={one} busy={busy === one.url} failed={failed === one.url}>
                <Button size="sm" aria-label={one.signedIn ? `Switch to ${one.name}` : `Sign in to ${one.name}`} disabled={busy !== null || moved} onClick={() => void choose(one)}>
                  {busy === one.url ? (one.signedIn ? "Checking" : "Opening") : one.signedIn ? "Switch" : "Sign in"}
                </Button>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button variant="ghost" size="icon-sm" aria-label={`More for ${one.name}`} disabled={busy !== null || moved}><MoreHorizontal /></Button>
                  </PopoverTrigger>
                  <PopoverContent align="end" className="w-[180px]">
                    <PopoverClose asChild>
                      <button type="button" onClick={() => setRemoving(one)} className="flex h-9 w-full items-center gap-2.5 rounded-field px-2.5 text-left text-body text-destructive outline-none transition-colors hover:bg-hover focus-visible:bg-hover"><Trash2 aria-hidden className="size-4" />Remove</button>
                    </PopoverClose>
                  </PopoverContent>
                </Popover>
              </Row>
            ))}
          </ul>
        </section>
      ) : null}

      <Button asChild className="mt-4">
        <Link href="/studio/gateway?new=1"><Plus aria-hidden />Connect another gateway</Link>
      </Button>

      <Sheet
        open={removing !== null}
        onOpenChange={(open) => !open && setRemoving(null)}
        title={`Remove ${removing?.name ?? ""}?`}
        description={`${removing?.signedIn ? "You’ll be signed out of it here. " : ""}Your account there stays as it is, and you can connect to it again with its address.`}
      >
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setRemoving(null)}>Cancel</Button>
          <Button variant="destructive" className="flex-1" onClick={() => removing && void remove(removing)}>Remove</Button>
        </div>
      </Sheet>
    </MotionConfig>
  );
}
