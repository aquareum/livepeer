"use client";

import { BrandBadge, BrandWordmark, cn, type Brand } from "@livepeer/ui";
import type { OperatorRole } from "@livepeer/api-client";
import { useEffect, useRef, type ComponentType, type ReactNode } from "react";

import { entryOf, grouped, isCurrent, type AdminNavItem } from "./admin-nav";
import { ConsoleAccountMenu, type ConsoleAccount } from "./account-menu";
import { OperatorRoleProvider } from "./role";

export interface ConsoleLinkProps {
  href: string;
  className?: string;
  children: ReactNode;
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

/**
 * The admin's frame: one sidebar and one panel on every instance. What is in the sidebar is the host's answer.
 * The frame is dark in both themes, which tells the admin from the app; the panel follows the theme.
 */
export function ConsoleShell({ brand, pathname, Link, nav, elsewhere, marks = {}, role, account, signOutAction, children }: ConsoleShellProps) {
  // On a phone the open page's entry may be past the end of the bar, as System is.
  const bar = useRef<HTMLElement>(null);
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const current = bar.current?.querySelector<HTMLElement>('[aria-current="page"]');
    if (bar.current && current) bar.current.scrollLeft = current.offsetLeft - (bar.current.clientWidth - current.offsetWidth) / 2;
    // In a short window the sidebar's list scrolls too. It moves only when the entry is out of sight.
    list.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: "nearest" });
  }, [pathname]);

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
          "flex h-8 items-center gap-2.5 rounded-full px-2.5 text-[13px] font-medium transition-colors duration-150",
          current ? "bg-active text-foreground" : "text-muted-foreground hover:bg-hover hover:text-foreground",
        )}
      >
        <Icon className="size-4 shrink-0" strokeWidth={1.75} />
        <span className="flex-1">{label}</span>
        {marks[item.href] ? <Mark says={marks[item.href] as string} /> : null}
      </Link>
    );
  };
  return (
    <div className="relative isolate flex h-dvh overflow-hidden text-foreground">
      {/* Behind the panel and not around it, so the pages in it keep the theme's own colours. */}
      <div aria-hidden className="dark-frame absolute inset-0 -z-10 bg-background" />
      <nav aria-label={`${brand.name} admin`} className="dark-frame hidden w-[216px] shrink-0 text-foreground flex-col px-3 py-4 md:flex">
        {/* The wordmark and the admin's name, one link home; the badge sparkles while it's hovered or focused. */}
        <Link href="/admin" aria-label={`${brand.name} admin home`} className="mb-2 flex h-8 shrink-0 items-center gap-2.5 self-start rounded-full px-2 outline-none focus-visible:ring-1 focus-visible:ring-ring">
          <BrandWordmark brand={brand} className="h-[12px] w-auto shrink-0" />
          <BrandBadge label="Admin" />
        </Link>
        {/* Said once, where it is always in view: why some controls aren't there. */}
        {role && ROLE_LINE[role] ? <p className="mb-1 shrink-0 px-2 text-[11px] leading-4 text-subtle-foreground">{ROLE_LINE[role]}</p> : null}
        {/* Only the entries scroll: the name above and the account below stay put. Each end fades, so a cut-off list looks cut off. */}
        <div ref={list} className="scrollbar-none -mx-3 min-h-0 flex-1 scroll-py-4 overflow-y-auto px-3 py-2 [mask-image:linear-gradient(to_bottom,transparent,black_8px,black_calc(100%-20px),transparent)]">
          {/* Someone with no role has too few pages to need headings. */}
          {role ? (
            grouped(nav).map(({ group, items }) => (
              <div key={group} role="group" aria-label={group} className="mb-3">
                <p aria-hidden className="px-2.5 pb-1 text-[11px] font-medium text-subtle-foreground">{group}</p>
                <div className="flex flex-col gap-0.5">{items.map(entry)}</div>
              </div>
            ))
          ) : (
            <div className="flex flex-col gap-0.5">{nav.map(entry)}</div>
          )}
        </div>
        <div className="shrink-0 pt-2">
          <ConsoleAccountMenu {...menu} expanded />
        </div>
      </nav>
      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:py-2 md:pr-2">
        {/* On a phone the entries scroll sideways and the account menu stays put at the end of the bar. */}
        <div className="dark-frame flex h-12 shrink-0 items-center gap-1 pr-2 text-foreground md:hidden">
          <nav ref={bar} aria-label={`${brand.name} admin`} className="scrollbar-none relative flex min-w-0 flex-1 items-center gap-1 overflow-x-auto px-3">
            {nav.map((item) => {
              const current = isCurrent(pathname, item);
              return (
                <Link key={item.href} href={item.href} aria-current={current ? "page" : undefined} className={cn("inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full px-3 text-[13px] font-medium", current ? "bg-active text-foreground" : "text-muted-foreground")}>
                  {entryOf(item.page).label}
                  {marks[item.href] ? <Mark says={marks[item.href] as string} /> : null}
                </Link>
              );
            })}
          </nav>
          <ConsoleAccountMenu {...menu} side="bottom" align="end" />
        </div>
        <main className="min-h-0 flex-1 overflow-y-auto bg-panel md:rounded-card md:ring-1 md:ring-hairline">
          {/* Someone with no role may change nothing, which is what a viewer may. */}
          <OperatorRoleProvider role={role ?? "viewer"}>{children}</OperatorRoleProvider>
        </main>
      </div>
    </div>
  );
}
