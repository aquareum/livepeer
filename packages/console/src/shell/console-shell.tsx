"use client";

import { BrandProduct, BrandWordmark, SIDEBAR, Sidebar, SidebarHeader, Tooltip, cn, useSidebar, seeUnderway, useUnderway, type Brand } from "@livepeer/ui";
import type { OperatorRole, SpendStanding } from "@livepeer/api-client";
import { ArrowLeft } from "lucide-react";
import { useEffect, useRef, useState, type ComponentType, type ReactNode } from "react";

import { ChatPanel } from "../chat/chat";
import { ChatProvider, useChat, type ConsoleChatProps } from "../chat/chat-state";
import { entryOf, grouped, isCurrent, phoneBar, type AdminNavItem } from "./admin-nav";
import { Balance, BalanceProvider, useBalance } from "./balance";
import { ConsoleAccountMenu, type ConsoleAccount } from "./account-menu";
import { JobsUnderway, Mark } from "./marks";
import { NoticesBell, NoticesProvider, type NoticesProps } from "./notices";
import { MENU_ROOM, PhoneMenu } from "./phone-menu";
import { OperatorRoleProvider } from "./role";

export interface ConsoleLinkProps {
  href: string;
  className?: string;
  children: ReactNode;
  title?: string;
  onClick?: () => void;
  /** Off where the page stays as it was scrolled. */
  scroll?: boolean;
  "aria-current"?: "page" | undefined;
}

export interface ConsoleShellProps {
  brand: Brand;
  pathname: string;
  Link: ComponentType<ConsoleLinkProps>;
  /** The entries whoever is signed in may open, in order. */
  nav: ReadonlyArray<AdminNavItem>;
  /** The way out of the admin: to the app, where there is one. */
  elsewhere: { href: string; label: string } | null;
  /** Shows the way out at the top of the sidebar too, and not only in the account menu. */
  back?: boolean;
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
  /** The chat, for someone who runs the instance. */
  chat?: ConsoleChatProps | null;
  /** Whether the sidebar starts open, read by the host from the SIDEBAR_COOKIE cookie so the first paint is already right. */
  initialOpen: boolean;
  children: ReactNode;
}

const ROLE_LINE: Partial<Record<OperatorRole, string>> = {
  viewer: "You're a viewer here: you can look, not change.",
  member: "You're a member here: pricing, keys, settings and the team are an owner's.",
};

/** The chat, where it was opened beside a page. On its own page it is the page. */
function Beside({ pathname }: { pathname: string }) {
  const chat = useChat();
  return chat?.beside && pathname !== chat.href ? <ChatPanel /> : null;
}

/** The admin's frame: one sidebar and one panel on every instance. What is in the sidebar is the host's answer. */
export function ConsoleShell({ brand, pathname, Link, nav, elsewhere, back = false, marks = {}, readBalance, notices, role, account, signOutAction, chat = null, initialOpen, children }: ConsoleShellProps) {
  const { open, toggle } = useSidebar(initialOpen);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // In a short window the sidebar's list scrolls. It moves only when the open page's entry is out of sight.
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname]);
  // On a phone, whether the bar has grown into the list of every page. What is behind it can't be reached meanwhile.
  const [listed, setListed] = useState(false);
  const bar = phoneBar(nav);
  const hasBar = bar.near.length > 1;

  // Opening Jobs is how someone sees what finished.
  const { finished } = useUnderway();
  const onJobs = nav.some((item) => item.page === "jobs" && isCurrent(pathname, item));
  useEffect(() => {
    if (onJobs && finished) seeUnderway();
  }, [onJobs, finished]);

  const balance = useBalance(pathname, readBalance);

  const { standing } = balance;
  const low = !standing || standing.funded_usd === 0 || standing.state === "active" ? null : standing.state === "at_risk" ? "caution" : "destructive";
  const menu = { account, role, Link, elsewhere, signOutAction };
  const entry = (item: AdminNavItem) => {
    const { label, icon: Icon } = entryOf(item.page);
    const current = isCurrent(pathname, item);
    return (
      <Tooltip key={item.href} side="right" content={open ? null : label}>
      <Link
        href={item.href}
        aria-current={current ? "page" : undefined}
        className={cn(
          SIDEBAR.entry.admin,
          "transition-colors duration-150",
          current ? cn(SIDEBAR.selected, "text-foreground") : "text-muted-foreground hover:bg-hover hover:text-foreground",
        )}
      >
        <Icon className={SIDEBAR.icon} strokeWidth={1.75} />
        <span className={cn("min-w-0 flex-1 overflow-hidden whitespace-nowrap", SIDEBAR.words)}>{label}</span>
        {item.page === "funding" ? (
          <>
            <span className={cn("absolute right-2.5", SIDEBAR.words)}><Balance standing={balance.standing} /></span>
            {/* The figure has no room beside the icon, but that it is running low still shows. */}
            {low ? <span className={cn(SIDEBAR.end, "group-data-open/side:hidden")}><Mark says="what is left needs looking at" tone={low} /></span> : null}
          </>
        ) : null}
        {item.page === "jobs" ? <span className={SIDEBAR.end}><JobsUnderway /></span> : null}
        {marks[item.href] ? <span className={SIDEBAR.end}><Mark says={marks[item.href] as string} /></span> : null}
      </Link>
      </Tooltip>
    );
  };
  return (
    <OperatorRoleProvider role={role ?? "viewer"}>
      <NoticesProvider notices={notices}>
      <ChatProvider chat={chat} pathname={pathname}>
        <div className={cn("flex h-dvh overflow-hidden bg-background pt-(--window-bar) text-foreground", hasBar && MENU_ROOM)}>
          <Sidebar label={`${brand.name} Console`} open={open}>
            {/* The wordmark and the console's name, one link home. The name turns green while the link is hovered or focused. */}
            <SidebarHeader brand={brand} open={open} onToggle={toggle}>
              <Link href="/console" aria-label={`${brand.name} Console home`} className={SIDEBAR.home}>
                <BrandWordmark brand={brand} className={SIDEBAR.wordmark} />
                <BrandProduct label="Console" />
              </Link>
            </SidebarHeader>
            {back && elsewhere ? (
              <Tooltip side="right" content={open ? null : elsewhere.label}>
                <Link href={elsewhere.href} className={cn(SIDEBAR.entry.admin, "mb-1 text-muted-foreground transition-colors duration-150 hover:bg-hover hover:text-foreground")}>
                  <ArrowLeft className={SIDEBAR.icon} strokeWidth={1.75} aria-hidden />
                  <span className={cn("min-w-0 flex-1 overflow-hidden whitespace-nowrap", SIDEBAR.words)}>{elsewhere.label}</span>
                </Link>
              </Tooltip>
            ) : null}
            {/* Said once, where it is always in view: why some controls aren't there. */}
            {role && ROLE_LINE[role] ? <p className={cn("mb-1 w-[224px] shrink-0 px-2 text-[11px] leading-4 text-subtle-foreground", SIDEBAR.words)}>{ROLE_LINE[role]}</p> : null}
            {/* Only the entries scroll: the name above and the account below stay put. Each end fades, so a cut-off list looks cut off. */}
            <div ref={list} className="scrollbar-none -mx-3 min-h-0 flex-1 scroll-py-4 overflow-y-auto px-3 py-2 [mask-image:linear-gradient(to_bottom,transparent,black_8px,black_calc(100%-20px),transparent)]">
              {/* Someone with no role has too few pages to need headings. */}
              {role ? (
                grouped(nav).map(({ group, headed, items }) => (
                  <div key={group} role="group" aria-label={group} className="mb-3">
                    {headed ? (
                      <div aria-hidden className="relative">
                        <p className={cn(SIDEBAR.heading, "whitespace-nowrap", SIDEBAR.words)}>{group}</p>
                        {/* Closed, a short line stands where the heading was, so the icons keep their places and their groups. */}
                        <span className="absolute left-2.5 top-2 h-px w-4 bg-hairline transition-opacity duration-200 group-data-open/side:opacity-0" />
                      </div>
                    ) : null}
                    <div className="flex flex-col gap-0.5">{items.map(entry)}</div>
                  </div>
                ))
              ) : (
                <div className="flex flex-col gap-0.5">{nav.map(entry)}</div>
              )}
            </div>
            {/* The bell keeps to the sidebar's edge, and rises above whoever is signed in as the edge reaches them. */}
            <div className={cn("relative shrink-0 pt-2 transition-[padding] duration-[360ms] ease-drawer", notices && "not-group-data-open/side:pt-12")}>
              <div className={cn("transition-[padding] duration-[360ms] ease-drawer", notices && "group-data-open/side:pr-10")}><ConsoleAccountMenu {...menu} expanded /></div>
              <div className="absolute bottom-11 right-0 transition-[bottom] duration-[360ms] ease-drawer group-data-open/side:bottom-0.5"><NoticesBell Link={Link} side="top" align="start" /></div>
            </div>
          </Sidebar>
          <div className="relative flex min-h-0 min-w-0 flex-1 flex-col md:py-2 md:pr-2">
            {/* On a phone the pages are in the bar at the bottom, where a thumb is. */}
            <div inert={listed} className="flex h-12 shrink-0 items-center gap-1 pl-4 pr-2 md:hidden">
              <Link href="/console" aria-label={`${brand.name} Console home`} className="mr-auto flex h-11 min-w-0 items-center rounded-full outline-none focus-visible:ring-1 focus-visible:ring-ring">
                <BrandWordmark brand={brand} className={SIDEBAR.wordmark} />
              </Link>
              <NoticesBell Link={Link} side="bottom" align="end" />
              <ConsoleAccountMenu {...menu} side="bottom" align="end" />
            </div>
            {/* `relative`, so the hidden inputs behind switches and file pickers scroll with the page and don't make the document taller.
                An outline and not a ring: Chrome paints a ring's corners white while a video plays in here. */}
            {/* Light from what Playground makes reaches past its page, and is cut off at the edge instead of making it scroll sideways. */}
            <main inert={listed} className="relative min-h-0 flex-1 overflow-y-auto overflow-x-hidden bg-panel pb-(--menu-room) md:rounded-card md:outline-1 md:outline-hairline">
              {/* Someone with no role may change nothing, which is what a viewer may. */}
              <BalanceProvider report={balance.report}>{children}</BalanceProvider>
            </main>
            {hasBar ? <PhoneMenu label={`${brand.name} Console`} pathname={pathname} Link={Link} bar={bar} groups={grouped(nav)} marks={marks} standing={balance.standing} open={listed} onOpenChange={setListed} /> : null}
          </div>
          <Beside pathname={pathname} />
        </div>
      </ChatProvider>
      </NoticesProvider>
    </OperatorRoleProvider>
  );
}
