"use client";

import { type Brand, BrandProduct, BrandWordmark, cn, SIDEBAR, Sidebar, SidebarHeader, Tooltip, useHouseBrand, useSidebar, useUnderway } from "@livepeer/ui";
import { motion } from "motion/react";
import type { ComponentType, ReactNode } from "react";

import { AccountMenu, type Account, type AccountGateway, type AccountSwitching } from "./account-menu";
import type { LinkProps } from "./link";
import type { MoneyShown } from "./money";
import { isActive, navItems } from "./nav";
import { AppProviders } from "./providers";

export interface AppShellProps {
  /** The instance's name and marks, from its config. */
  brand: Brand;
  /** The product's own name, after the wordmark. Null where the instance has a brand of its own. */
  product: "Studio" | "Console" | null;
  pathname: string;
  /** The host's link component, so the shell stays framework-agnostic. */
  Link: ComponentType<LinkProps>;
  /** Routes that exist in this build; others are shown but not yet reachable. */
  availableRoutes: ReadonlyArray<string>;
  /** Sections the instance can switch off; switched off, they aren’t shown. With `app` off only the API view is left. */
  features: { app: boolean; characters: boolean; connect: boolean; developers: boolean; admin: boolean; phones: boolean };
  /** Whether the instance shows credits or dollars, and whether a person has a plan or a budget. */
  money: MoneyShown;
  /** Recent conversations, listed when the sidebar is open. */
  recents: ReadonlyArray<{ href: string; title: string }>;
  /** The signed-in person, or null for a guest. */
  account: Account | null;
  /** The accounts the person can work in and how to switch; null for a guest or where there are no workspaces. */
  switching: AccountSwitching | null;
  signOutAction: string;
  signInHref: string;
  consoleAvailable: boolean;
  /** The gateway someone chose, for the account menu. */
  gateway?: AccountGateway | null;
  /** Whether the sidebar starts open, read by the host from the SIDEBAR_COOKIE cookie so the first paint is already right. */
  initialOpen: boolean;
  children: ReactNode;
}

/** Beside Create while something is being made there, and a green dot once it has finished, until Create is opened. */
function CreateUnderway({ className }: { className?: string }) {
  const { going, finished } = useUnderway();
  if (going === 0 && !finished) return null;
  return (
    <>
      <span aria-hidden className={cn("size-3 shrink-0 rounded-full transition-[background-color,border-color,transform] duration-300 ease-out-expo", going > 0 ? "animate-spin border-2 border-hairline border-t-foreground" : "scale-[0.7] bg-brand-fill", className)} />
      <span className="sr-only">, {going > 0 ? "something is being made" : "something is ready"}</span>
    </>
  );
}

export function AppShell({ brand, product, pathname, Link, availableRoutes, features, money, recents, account, switching, signOutAction, signInHref, consoleAvailable, gateway = null, initialOpen, children }: AppShellProps) {
  const current = switching?.accounts.accounts.find((entry) => entry.id === switching.accounts.current) ?? null;
  const menu = { account, switching, signOutAction, signInHref, consoleAvailable, gateway };
  const items = navItems(features);
  // With no app there is no Home: the mark leads to the API view.
  const home = features.app ? "/studio" : "/developers";
  const homeLabel = product ? `${brand.name} ${product} home` : `${brand.name} home`;
  // The phone's tab bar holds the first few; with no app the rest are reached from the account menu.
  const tabs = items.filter((item) => item.primary);
  const overflow = items.filter((item) => !item.primary);
  const { open, toggle } = useSidebar(initialOpen);
  const house = useHouseBrand();
  const reachable = (href: string) => !features.app || availableRoutes.includes(href);

  return (
    <AppProviders brand={brand} Link={Link} account={current} app={features.app} phones={features.phones} money={money}>
    {/* Fades in once when the page loads; the layout persists across navigation, so it doesn't repeat. */}
    <div data-house={house || undefined} className="flex h-dvh pt-(--window-bar) animate-[fade-in_360ms_var(--ease-out-expo)] overflow-hidden bg-background text-foreground">
      {/* Sidebar (tablet and up): open, or down to its icons */}
      <Sidebar label="Primary" open={open}>
        <SidebarHeader open={open} onToggle={toggle}>
          <Link href={home} aria-label={homeLabel} className={SIDEBAR.home}>
            <BrandWordmark className={SIDEBAR.wordmark} />
            {product ? <BrandProduct label={product} /> : null}
          </Link>
        </SidebarHeader>
        <div className="flex shrink-0 flex-col gap-1">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          const content = (
            <>
              {active ? (
                <motion.span
                  layoutId="rail-active"
                  transition={{ type: "spring", stiffness: 420, damping: 36 }}
                  className={cn("absolute inset-0 rounded-full", SIDEBAR.selected)}
                />
              ) : null}
              <item.icon className={cn("relative", SIDEBAR.icon)} strokeWidth={1.75} />
              <span className={cn("relative min-w-0 flex-1 overflow-hidden whitespace-nowrap", SIDEBAR.words)}>{item.label}</span>
              {item.href === "/studio/create" ? <span className={SIDEBAR.end}><CreateUnderway /></span> : null}
            </>
          );
          const className = cn(
            SIDEBAR.entry.app,
            "transition-colors duration-200",
            active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          );
          return (
            <Tooltip key={item.href} side="right" content={open ? null : item.label}>
              {reachable(item.href) ? (
                <Link href={item.href} data-nav={item.href} className={className} aria-current={active ? "page" : undefined}>
                  {content}
                </Link>
              ) : (
                <span className={cn(className, "cursor-default opacity-45 hover:text-muted-foreground")} title="Built in a later slice">
                  {content}
                </span>
              )}
            </Tooltip>
          );
        })}
        </div>
        {recents.length > 0 ? (
          <div inert={!open} className={cn("mt-4 flex min-h-0 flex-1 flex-col", SIDEBAR.words)}>
            <p className={SIDEBAR.heading}>Recent</p>
            <ul className="scrollbar-none min-h-0 flex-1 overflow-y-auto">
              {recents.map((recent) => (
                <li key={recent.href}>
                  <Link
                    href={recent.href}
                    aria-current={pathname === recent.href ? "page" : undefined}
                    className={cn(
                      "block h-9 truncate rounded-full px-2.5 text-body leading-9 transition-colors duration-150 hover:bg-hover hover:text-foreground",
                      pathname === recent.href ? "bg-hover text-foreground" : "text-muted-foreground",
                    )}
                  >
                    {recent.title}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        <div className="mt-auto flex shrink-0 pt-2">
          {/* A guest's corner is a way in, which there is no room for beside the icons. */}
          <AccountMenu {...menu} expanded={open || account !== null} />
        </div>
      </Sidebar>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:py-2 md:pr-2">
        {/* Top bar (phone) */}
        <header className="flex h-14 items-center justify-between px-4 md:hidden">
          <Link href={home} aria-label={homeLabel} className="inline-flex h-10 items-center gap-[7px] rounded-full text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring">
            <BrandWordmark className={SIDEBAR.wordmark} />
            {product ? <BrandProduct label={product} /> : null}
          </Link>
          <AccountMenu {...menu} more={overflow} side="bottom" />
        </header>

        {/* Light from a shot reaches past its page, and is cut off at the edge instead of making it scroll sideways. */}
        <main className="relative flex min-h-0 flex-1 flex-col overflow-y-auto overflow-x-hidden bg-panel pb-[88px] md:rounded-card md:pb-0 md:outline-1 md:outline-hairline">
          {children}
        </main>

        {/* Tab bar (phone) */}
        <nav
          aria-label="Primary"
          className="fixed inset-x-3 bottom-3 z-40 flex h-16 items-center justify-around rounded-sheet border border-hairline bg-popover/90 px-2 shadow-float backdrop-blur-xl md:hidden"
        >
          {tabs.map((item) => {
            const active = isActive(pathname, item.href);
            const className = cn(
              "relative flex w-16 flex-col items-center gap-1 text-[10.5px] font-medium",
              active ? "text-foreground" : "text-muted-foreground",
            );
            const content = (
              <>
                <item.icon className="size-5" strokeWidth={1.75} />
                {item.label}
                {item.href === "/studio/create" ? <CreateUnderway className="absolute -top-1 right-2" /> : null}
              </>
            );
            return reachable(item.href) ? (
              <Link key={item.href} href={item.href} data-nav={item.href} className={className} aria-current={active ? "page" : undefined}>
                {content}
              </Link>
            ) : (
              <span key={item.href} className={cn(className, "opacity-45")}>
                {content}
              </span>
            );
          })}
        </nav>
      </div>
    </div>
    </AppProviders>
  );
}
