"use client";

import type { SpendStanding } from "@livepeer/api-client";
import { cn, EASE_OUT_EXPO } from "@livepeer/ui";
import { X, type LucideIcon } from "lucide-react";
import { animate, AnimatePresence, motion, MotionConfig, useMotionValue, type PanInfo } from "motion/react";
import { useEffect, useLayoutEffect, useRef, useState, type ComponentType, type MouseEvent, type ReactNode } from "react";

import { entryOf, isCurrent, type AdminNavGroup, type AdminNavItem } from "./admin-nav";
import { Balance } from "./balance";
import type { ConsoleLinkProps } from "./console-shell";
import { JobsUnderway, Mark } from "./marks";

/** Put on the shell: the room a page leaves at its end, so that nothing on it stays behind the bar. */
export const MENU_ROOM = "[--menu-room:calc(76px+max(14px,env(safe-area-inset-bottom)))] md:[--menu-room:0px]";

const BAR_HEIGHT = 64;
/** One change of shape: the surface, and everything on it that is in both shapes. */
const GROW = { duration: 0.46, ease: EASE_OUT_EXPO } as const;
/** What takes its place can be pressed at once. */
const HERE = { opacity: 1, pointerEvents: "auto" } as const;
const LEAVE = { opacity: 0, pointerEvents: "none", transition: { duration: 0.11 } } as const;
const LIST_WIDTH = "min(420px, calc(100vw - 16px))";
/** In the middle of the surface at its final width from the start, so that growing never moves what is on it. */
const centred = (width: string) => ({ width, left: `calc(50% - ${width} / 2)` });

/** Two lines, which cross into Close. */
function MenuLines({ className }: { className?: string }) {
  return <svg aria-hidden viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" className={className}><path d="M5 9h14M5 15h14" /></svg>;
}

/** Behind the open page's name. It slides from one page to the next, and from the bar to the list. */
function Here({ radius }: { radius: number }) {
  return <motion.span aria-hidden layoutId="here" layoutCrossfade={false} transition={GROW} style={{ borderRadius: radius }} className="absolute inset-0 bg-active light:bg-foreground/[0.055]" />;
}

interface NameProps {
  icon: LucideIcon | typeof MenuLines;
  label: string;
  /** At the mark's corner, in the bar. */
  badge?: ReactNode;
}

/** The mark and name of something that is in the bar and in the list, small in one and full size in the other. It moves between them. */
function Moves({ id, icon: Icon, label, badge }: NameProps & { id: string }) {
  return (
    <>
      <motion.span layoutId={`${id}-mark`} layout="position" layoutCrossfade={false} transition={GROW} className="relative block shrink-0">
        <Icon className="size-5" strokeWidth={1.75} />
        {badge ? <span className="absolute -top-1 left-[19px] flex">{badge}</span> : null}
      </motion.span>
      <motion.span layoutId={`${id}-name`} layoutCrossfade={false} transition={GROW} className="relative block whitespace-nowrap">{label}</motion.span>
    </>
  );
}

/** What is only in the list. It comes in once there is room for it. */
function Arrives({ className, children }: { className?: string; children: ReactNode }) {
  return <motion.span initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.32, delay: 0.08, ease: EASE_OUT_EXPO }} className={className}>{children}</motion.span>;
}

export interface PhoneMenuProps {
  /** What the navigation is called, to a screen reader. */
  label: string;
  pathname: string;
  Link: ComponentType<ConsoleLinkProps>;
  bar: { near: ReadonlyArray<AdminNavItem>; menu: boolean };
  groups: ReadonlyArray<AdminNavGroup>;
  marks: Readonly<Record<string, string>>;
  standing: SpendStanding | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

/**
 * The console's pages on a phone: a bar with the ones looked at most, which grows into the list of all of them and
 * shrinks back. A tap opens and closes it, and so does a swipe.
 */
export function PhoneMenu({ label, pathname, Link, bar, groups, marks, standing, open, onOpenChange }: PhoneMenuProps) {
  // The page asked for counts as open at once, though it takes a moment to arrive.
  const [asked, setAsked] = useState<{ href: string; from: string } | null>(null);
  if (asked && asked.from !== pathname) setAsked(null);
  const at = asked?.from === pathname ? asked.href : pathname;

  const surface = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const dragged = useRef(false);
  /** How far a finger has pulled the surface. */
  const pulled = useMotionValue(0);
  const [height, setHeight] = useState(BAR_HEIGHT);
  // Taller than the screen, as on a phone held sideways, the list scrolls and a swipe is for that.
  const [scrolls, setScrolls] = useState(false);

  useLayoutEffect(() => {
    const element = list.current;
    if (!open || !element) return;
    const measure = () => {
      setHeight(element.offsetHeight);
      setScrolls(element.scrollHeight > element.clientHeight + 1);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [open]);

  useEffect(() => {
    if (!open) return;
    list.current?.querySelector<HTMLElement>('[aria-current="page"], a')?.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onOpenChange(false);
    };
    // On a wider window the sidebar takes over, and what is behind the list has to be reachable again.
    const wide = window.matchMedia("(min-width: 768px)");
    const onWide = () => onOpenChange(false);
    window.addEventListener("keydown", onKey);
    wide.addEventListener("change", onWide);
    const shown = surface.current;
    return () => {
      window.removeEventListener("keydown", onKey);
      wide.removeEventListener("change", onWide);
      requestAnimationFrame(() => shown?.querySelector<HTMLElement>('[data-menu][aria-expanded="false"]')?.focus({ preventScroll: true }));
    };
  }, [open, onOpenChange]);

  // Going back a page puts the list away too.
  useEffect(() => onOpenChange(false), [pathname, onOpenChange]);

  const swipes = bar.menu && !(open && scrolls);
  // It gives with the finger the way that does something, and hardly at all the other way.
  const onPan = (_: unknown, { offset }: PanInfo) => {
    if (!swipes) return;
    dragged.current = true;
    pulled.set(offset.y * (open ? (offset.y > 0 ? 0.8 : 0.04) : offset.y < 0 ? 0.35 : 0.04));
  };
  const onPanEnd = (_: unknown, { offset, velocity }: PanInfo) => {
    if (!swipes) return;
    animate(pulled, 0, GROW);
    if (open ? offset.y > 56 || velocity.y > 500 : offset.y < -20) onOpenChange(!open);
    // After the click the browser may send for the same touch.
    setTimeout(() => { dragged.current = false; });
  };
  const onClickCapture = (event: MouseEvent) => {
    if (!dragged.current) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const go = (href: string) => {
    if (href !== pathname) setAsked({ href, from: pathname });
    onOpenChange(false);
  };
  const beyond = bar.menu && !bar.near.some((item) => isCurrent(at, item));
  const hidden = Object.entries(marks).filter(([href]) => !bar.near.some((item) => item.href === href)).map(([, says]) => says);
  const low = standing !== null && standing.funded_usd > 0 && standing.state !== "active" && !bar.near.some(({ page }) => page === "funding");

  const inBar = (item: AdminNavItem) => {
    const current = isCurrent(at, item);
    const { label: name, icon } = entryOf(item.page);
    return (
      <Link key={item.href} href={item.href} onClick={() => go(item.href)} aria-current={current ? "page" : undefined} className={cn(SLOT, current ? "text-foreground" : "text-muted-foreground")}>
        {current ? <Here radius={26} /> : null}
        <Moves id={item.page} icon={icon} label={name} badge={item.page === "jobs" ? <JobsUnderway /> : marks[item.href] ? <Mark says={marks[item.href] as string} /> : null} />
      </Link>
    );
  };
  const inList = (item: AdminNavItem) => {
    const current = isCurrent(at, item);
    const { label: name, icon: Icon } = entryOf(item.page);
    return (
      <Link key={item.href} href={item.href} onClick={() => go(item.href)} aria-current={current ? "page" : undefined} className={ROW}>
        {current ? <Here radius={22} /> : null}
        {bar.near.includes(item) ? <Moves id={item.page} icon={Icon} label={name} /> : (
          <Arrives className="relative flex items-center gap-3 whitespace-nowrap"><Icon className="size-5 shrink-0" strokeWidth={1.75} />{name}</Arrives>
        )}
        <Arrives className="relative ml-auto flex items-center gap-1.5">
          {item.page === "funding" ? <Balance standing={standing} /> : null}
          {item.page === "jobs" ? <JobsUnderway /> : null}
          {marks[item.href] ? <Mark says={marks[item.href] as string} /> : null}
        </Arrives>
      </Link>
    );
  };
  // A button and not one more name in the list, where Menu was, so the same thumb closes it. It stays put when the list scrolls.
  const close = (
    <button type="button" data-menu aria-expanded onClick={() => onOpenChange(false)} className={cn("absolute bottom-2 right-2 flex h-11 w-[calc(50%-10px)] items-center justify-center gap-2 rounded-full bg-primary text-[15px] font-medium text-primary-foreground", FOCUS)}>
      <Moves id="menu" icon={X} label="Close" />
    </button>
  );
  // An odd last group has the width to itself, and Close is over the place its names leave.
  const alone = groups.length % 2 === 1;

  const slots = bar.near.length + (bar.menu ? 1 : 0);
  const barWidth = `min(${slots * 81}px, calc(100vw - 16px))`;
  return (
    <MotionConfig reducedMotion="user">
      <div className="md:hidden">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-(--menu-room) bg-gradient-to-t from-panel from-25% to-transparent" />
        <div aria-hidden onClick={() => onOpenChange(false)} className={cn("fixed inset-0 z-30 bg-overlay transition-opacity duration-240 ease-out-expo", !open && "pointer-events-none opacity-0")} />
        <div className="pointer-events-none absolute inset-x-0 bottom-[max(14px,env(safe-area-inset-bottom))] z-30 flex justify-center">
          <motion.div
            ref={surface}
            onPan={onPan}
            onPanEnd={onPanEnd}
            onClickCapture={onClickCapture}
            style={{ width: open ? LIST_WIDTH : barWidth, height: open ? height : BAR_HEIGHT, y: pulled }}
            className="pointer-events-auto relative touch-none overflow-hidden rounded-[32px] border border-hairline bg-popover shadow-float transition-[width,height] duration-460 ease-out-expo motion-reduce:transition-none"
          >
            <AnimatePresence initial={false}>
              {open ? (
                <motion.nav key="list" initial={false} aria-label={label} animate={HERE} exit={LEAVE} style={centred(LIST_WIDTH)} className="absolute -bottom-px">
                  <div ref={list} className={cn("scrollbar-none grid max-h-[calc(100dvh-28px)] grid-cols-2 gap-x-1 gap-y-2.5 px-2 pb-2 pt-4", scrolls ? "touch-pan-y overflow-y-auto overscroll-contain" : "overflow-hidden")}>
                    {groups.map(({ group, headed, items }, index) => {
                      const last = alone && index === groups.length - 1;
                      return (
                        <div key={group} role="group" aria-label={group} className={cn(last && "col-span-2")}>
                          {/* Without a heading its room stays, so the names line up with the group beside it. */}
                          {headed ? <Arrives className="block px-3.5 text-[12px] font-medium leading-7 text-muted-foreground"><span aria-hidden>{group}</span></Arrives> : <span aria-hidden className="block h-7" />}
                          <div className={cn("grid gap-x-1", last && "grid-cols-2")}>
                            {items.map(inList)}
                            {last ? <span aria-hidden className="col-start-2 h-11" /> : null}
                          </div>
                        </div>
                      );
                    })}
                    {alone ? null : <span aria-hidden className="col-start-2 h-11" />}
                  </div>
                  {/* It can be pulled down. */}
                  {scrolls ? null : <span aria-hidden className="absolute left-1/2 top-2 h-1 w-9 -translate-x-1/2 rounded-full bg-foreground/20" />}
                  {close}
                </motion.nav>
              ) : (
                <motion.nav key="bar" initial={false} aria-label={label} animate={HERE} exit={LEAVE} style={{ ...centred(barWidth), height: BAR_HEIGHT }} className="absolute -bottom-px grid auto-cols-fr grid-flow-col p-1.5">
                  {bar.near.map(inBar)}
                  {bar.menu ? (
                    <button type="button" data-menu aria-expanded={false} onClick={() => onOpenChange(true)} className={cn(SLOT, beyond ? "text-foreground" : "text-muted-foreground")}>
                      {beyond ? <Here radius={26} /> : null}
                      <Moves id="menu" icon={MenuLines} label="Menu" badge={low ? <Mark says={standing.state === "at_risk" ? "funding is running low" : "nothing is left to pay the network"} tone={standing.state === "at_risk" ? "caution" : "destructive"} /> : hidden[0] ? <Mark says={hidden[0]} /> : null} />
                    </button>
                  ) : null}
                </motion.nav>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </MotionConfig>
  );
}

const FOCUS = "outline-none focus-visible:ring-1 focus-visible:ring-inset focus-visible:ring-ring select-none [-webkit-touch-callout:none] [-webkit-user-drag:none]";
const SLOT = cn("relative flex min-w-0 flex-col items-center justify-center gap-[3px] rounded-[26px] text-[11px] font-medium leading-[14px] transition-colors duration-200", FOCUS);
const ROW = cn("relative flex h-11 w-full min-w-0 items-center gap-3 rounded-full px-3.5 text-left text-[15px] font-medium leading-5 text-foreground", FOCUS);
