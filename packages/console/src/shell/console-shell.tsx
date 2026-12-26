"use client";

import { BrandBadge, BrandWordmark, SIDEBAR, cn, seeUnderway, useUnderway, type Brand } from "@livepeer/ui";
import type { OperatorRole, SpendStanding } from "@livepeer/api-client";
import { useEffect, useRef, type ComponentType, type ReactNode } from "react";

import { entryOf, grouped, isCurrent, type AdminNavItem } from "./admin-nav";
import { Balance, BalanceProvider, useBalance } from "./balance";
import { ConsoleAccountMenu, type ConsoleAccount } from "./account-menu";
import { NoticesBell, NoticesProvider, type NoticesProps } from "./notices";
import { OperatorRoleProvider } from "./role";

export interface ConsoleLinkProps {
  href: string;
  className?: string;
  children: ReactNode;
  title?: string;
  onClick?: () => void;
  "aria-current"?: "page" | undefined;
}

/** A quiet mark on a page's name in the navigation: something there is new, said in words to a screen reader. */
function Mark({ says }: { says: string }) {
  return (
    <>
      <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-foreground" />
      <span className="sr-only">, {says}</span>
    </>
  );
}

/** Beside Jobs while something started in this tab is going, and a dot once it has finished, until Jobs is opened. */
function JobsUnderway() {
  const { going, finished } = useUnderway();
  if (going === 0 && !finished) return null;
  return (
    <>
      <span aria-hidden className={cn("size-3 shrink-0 rounded-full transition-[background-color,border-color,transform] duration-300 ease-out-expo", going > 0 ? "animate-spin border-2 border-hairline border-t-foreground" : "scale-[0.6] bg-brand-fill")} />
      <span className="sr-only">, {going > 0 ? "a job is running" : "a job finished"}</span>
    </>
  );
}

export interface ConsoleShellProps {
  brand: Brand;
  pathname: string;
  Link: ComponentType<ConsoleLinkProps>;
  /** The entries whoever is signed in may open, in order. */
  nav: ReadonlyArray<AdminNavItem>;
  /** The way out of the admin: to the app, where there is one. */
  elsewhere: { href: string; label: string } | null;
  /** Entries to mark with a dot, by address, each with what the dot means. */
  marks?: Readonly<Record<string, string>>;
  /** Reads what the instance has left, which Funding's entry shows. Null for someone who can't open Funding. */
  readBalance: (() => Promise<SpendStanding | null>) | null;
  /** What the bell holds, for someone who runs the instance. Null for anyone else, who gets no bell. */
  notices: NoticesProps | null;
  /** What the signed-in person may do. Null for a teammate who uses the instance and doesn't run it. */
  role: OperatorRole | null;
  /** Who is signed in, for the account menu at the foot of the sidebar. */
  account: ConsoleAccount;
  /** Where the account menu's sign-out form posts. */
  signOutAction: string;
  children: ReactNode;
}

const ROLE_LINE: Partial<Record<OperatorRole, string>> = {
  viewer: "You're a viewer here: you can look, not change.",
  member: "You're a member here: pricing, keys, settings and the team are an owner's.",
};

/** The admin's frame: one sidebar and one panel on every instance. What is in the sidebar is the host's answer. */
export function ConsoleShell({ brand, pathname, Link, nav, elsewhere, marks = {}, readBalance, notices, role, account, signOutAction, children }: ConsoleShellProps) {
  // On a phone the open page's entry may be past the end of the bar, as System is.
  const bar = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const current = bar.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (bar.current && current) bar.current.scrollLeft = current.offsetLeft - (bar.current.clientWidth - current.offsetWidth) / 2;
    // In a short window the sidebar's list scrolls too. It moves only when the entry is out of sight.
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

  // Opening Jobs is how someone sees what finished.
  const { finished } = useUnderway();
  const onJobs = nav.some((item) => item.page === "jobs" && isCurrent(pathname, item));
  useEffect(() => {
    if (onJobs && finished) seeUnderway();
  }, [onJobs, finished]);

  const balance = useBalance(pathname, readBalance);

  const menu = { account, role, Link, elsewhere, signOutAction };
  const entry = (item: AdminNavItem) => {
    const { label, icon: Icon } = entryOf(item.page);
    const current = isCurrent(pathname, item);
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={current ? "page" : undefined}
        className={cn(
          SIDEBAR.entry.admin,
          "transition-colors duration-150",
          current ? cn(SIDEBAR.selected, "text-foreground") : "text-muted-foreground hover:bg-hover hover:text-foreground",
        )}
      >
        <Icon className={SIDEBAR.icon} strokeWidth={1.75} />
        <span className="flex-1">{label}</span>
        {item.page === "funding" ? <Balance standing={balance.standing} /> : null}
        {item.page === "jobs" ? <JobsUnderway /> : null}
        {marks[item.href] ? <Mark says={marks[item.href] as string} /> : null}
      </Link>
    );
  };
  return (
    <OperatorRoleProvider role={role ?? "viewer"}>
      <NoticesProvider notices={notices}>
        <div className="flex h-dvh overflow-hidden bg-background text-foreground">
          <nav aria-label={`${brand.name} Console`} className={cn("hidden w-[240px] shrink-0 flex-col md:flex", SIDEBAR.inset)}>
            {/* The wordmark and the admin's name, one link home; the badge sparkles while it's hovered or focused. */}
            <Link href="/console" aria-label={`${brand.name} Console home`} className={cn(SIDEBAR.header, "gap-2.5 self-start rounded-full px-2 outline-none focus-visible:ring-1 focus-visible:ring-ring")}>
              <BrandWordmark brand={brand} className={SIDEBAR.wordmark.admin} />
              <BrandBadge label="Console" />
            </Link>
            {/* Said once, where it is always in view: why some controls aren't there. */}
            {role && ROLE_LINE[role] ? <p className="mb-1 shrink-0 px-2 text-[11px] leading-4 text-subtle-foreground">{ROLE_LINE[role]}</p> : null}
            {/* Only the entries scroll: the name above and the account below stay put. Each end fades, so a cut-off list looks cut off. */}
            <div ref={list} className="scrollbar-none -mx-3 min-h-0 flex-1 scroll-py-4 overflow-y-auto px-3 py-2 [mask-image:linear-gradient(to_bottom,transparent,black_8px,black_calc(100%-20px),transparent)]">
              {/* Someone with no role has too few pages to need headings. */}
              {role ? (
                grouped(nav).map(({ group, items }) => (
                  <div key={group} role="group" aria-label={group} className="mb-3">
                    <p aria-hidden className={SIDEBAR.heading}>{group}</p>
                    <div className="flex flex-col gap-0.5">{items.map(entry)}</div>
                  </div>
                ))
              ) : (
                <div className="flex flex-col gap-0.5">{nav.map(entry)}</div>
              )}
            </div>
            <div className="flex shrink-0 items-center gap-1 pt-2">
              <div className="min-w-0 flex-1"><ConsoleAccountMenu {...menu} expanded /></div>
              <NoticesBell Link={Link} side="top" align="start" />
            </div>
          </nav>
          <div className="flex min-h-0 min-w-0 flex-1 flex-col md:py-2 md:pr-2">
            {/* On a phone the entries scroll sideways and the account menu stays put at the end of the bar. */}
            <div className="flex h-12 shrink-0 items-center gap-1 pr-2 md:hidden">
              <nav ref={bar} aria-label={`${brand.name} Console`} className="scrollbar-none relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-3">
                {nav.map((item) => {
                  const current = isCurrent(pathname, item);
                  return (
                    <Link key={item.href} href={item.href} aria-current={current ? "page" : undefined} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium", current ? "bg-active text-foreground" : "text-muted-foreground")}>
                      {entryOf(item.page).label}
                      {item.page === "funding" ? <Balance standing={balance.standing} /> : null}
                      {item.page === "jobs" ? <JobsUnderway /> : null}
                      {marks[item.href] ? <Mark says={marks[item.href] as string} /> : null}
                    </Link>
                  );
                })}
              </nav>
              <NoticesBell Link={Link} side="bottom" align="end" />
              <ConsoleAccountMenu {...menu} side="bottom" align="end" />
            </div>
            {/* `relative`, so the hidden inputs behind switches and file pickers scroll with the page and don't make the document taller.
                An outline and not a ring: Chrome paints a ring's corners white while a video plays in here. */}
            {/* Light from what Playground makes reaches past its page, and is cut off at the edge instead of making it scroll sideways. */}
            <main className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-panel md:rounded-card md:outline-1 md:outline-hairline">
              {/* Someone with no role may change nothing, which is what a viewer may. */}
              <BalanceProvider report={balance.report}>{children}</BalanceProvider>
            </main>
          </div>
        </div>
      </NoticesProvider>
    </OperatorRoleProvider>
  );
}
