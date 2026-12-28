"use client";

import { BrandBadge, BrandSymbol, BrandWordmark, SIDEBAR, cn, useUnderway, type Brand } from "@livepeer/ui";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useState, type ComponentType, type ReactNode } from "react";

import { AccountMenu, type Account, type AccountGateway, type AccountSwitching } from "./account-menu";
import type { LinkProps } from "./link";
import type { MoneyShown } from "./money";
import { isActive, navItems } from "./nav";
import { AppProviders } from "./providers";
import { SIDEBAR_COOKIE } from "./sidebar";
import { useSignInDoor } from "./sign-in-door";

export interface AppShellProps {
  /** The instance's name and marks, from its config. */
  brand: Brand;
  /** The product's own name, in a badge beside the logo. Null where the instance has a brand of its own. */
  badge: string | null;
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


/** Collapsed, the mark is the toggle: it turns into the open icon on hover or focus. */
function SidebarToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={open ? "Close sidebar" : "Open sidebar"}
      aria-expanded={open}
      className={cn(
        "group relative inline-flex shrink-0 items-center justify-center rounded-full transition-[background-color,color,transform] duration-200 ease-out-expo hover:bg-hover active:scale-[0.92]",
        open ? "size-8 text-muted-foreground hover:text-foreground" : "mx-auto size-10 text-foreground",
      )}
    >
      {open ? (
        <PanelLeftClose className="size-4" strokeWidth={1.75} />
      ) : (
        <>
          {/* The fade sits on a wrapper: a tinted mark puts its class on an invisible sizing image. */}
          <span className="inline-flex transition-[opacity,transform] duration-200 ease-out-expo group-hover:scale-75 group-hover:opacity-0 group-focus-visible:scale-75 group-focus-visible:opacity-0">
            <BrandSymbol className="h-[20px] w-auto" />
          </span>
          <PanelLeftOpen
            className="absolute size-[18px] scale-75 opacity-0 transition-[opacity,transform] duration-200 ease-out-expo group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100"
            strokeWidth={1.75}
          />
        </>
      )}
    </button>
  );
}

/** Beside Create while something is being made there, and a green dot once it has finished, until Create is opened. */
function CreateUnderway({ className }: { className: string }) {
  const { going, finished } = useUnderway();
  if (going === 0 && !finished) return null;
  return (
    <>
      <span aria-hidden className={cn("size-3 shrink-0 rounded-full transition-[background-color,border-color,transform] duration-300 ease-out-expo", going > 0 ? "animate-spin border-2 border-hairline border-t-foreground" : "scale-[0.7] bg-brand-fill", className)} />
      <span className="sr-only">, {going > 0 ? "something is being made" : "something is ready"}</span>
    </>
  );
}

export function AppShell({ brand, badge, pathname, Link, availableRoutes, features, money, recents, account, switching, signOutAction, signInHref, consoleAvailable, gateway = null, initialOpen, children }: AppShellProps) {
  const current = switching?.accounts.accounts.find((entry) => entry.id === switching.accounts.current) ?? null;
  const menu = { account, switching, signOutAction, signInHref, consoleAvailable, gateway };
  // While the page asks for something, everything around it steps back.
  const quiet = (useSignInDoor()?.asking ?? null) !== null;
  const items = navItems(features);
  // With no app there is no Home: the mark leads to the API view.
  const home = features.app ? "/studio" : "/developers";
  const homeLabel = badge ? `${brand.name} ${badge} home` : `${brand.name} home`;
  // The phone's tab bar holds the first few; with no app the rest are reached from the account menu.
  const tabs = items.filter((item) => item.primary);
  const overflow = items.filter((item) => !item.primary);
  const [open, setOpen] = useState(initialOpen);

  const toggle = useCallback(() => {
    setOpen((current) => {
      const next = !current;
      document.cookie = `${SIDEBAR_COOKIE}=${next ? "open" : "closed"}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }, []);

  const reachable = (href: string) => !features.app || availableRoutes.includes(href);

  return (
    <AppProviders brand={brand} Link={Link} account={current} app={features.app} phones={features.phones} money={money}>
    {/* Fades in once when the page loads; the layout persists across navigation, so it doesn't repeat. */}
    <div className="flex h-dvh animate-[fade-in_360ms_var(--ease-out-expo)] overflow-hidden bg-background text-foreground">
      {/* Sidebar (tablet and up): a rail of icons, or open with the wordmark and labels */}
      <nav
        aria-label="Primary"
        data-open={open || undefined}
        inert={quiet}
        className={cn(quiet && "opacity-35", "sticky top-0 hidden h-dvh w-[76px] shrink-0 flex-col overflow-hidden transition-[width,opacity] duration-300 ease-out-expo data-[open]:w-[240px] md:flex", "gap-1", SIDEBAR.inset)}
      >
        <div className={open ? cn(SIDEBAR.header, "justify-between") : "mb-3 flex h-10 items-center"}>
          {open ? (
            <>
              <Link href={home} aria-label={homeLabel} className="inline-flex h-8 items-center gap-2.5 rounded-full px-2 text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring">
                <BrandWordmark className={badge ? SIDEBAR.wordmark.admin : SIDEBAR.wordmark.app} />
                {badge ? <BrandBadge label={badge} /> : null}
              </Link>
              <SidebarToggle open onToggle={toggle} />
            </>
          ) : (
            <SidebarToggle open={false} onToggle={toggle} />
          )}
        </div>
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
              <item.icon className={cn("relative", open ? SIDEBAR.icon : "size-[18px] shrink-0")} strokeWidth={1.75} />
              <span
                className={cn("relative whitespace-nowrap font-medium", open ? "" : "text-[10.5px] leading-3")}
              >
                {item.label}
              </span>
              {item.href === "/studio/create" ? <CreateUnderway className={open ? "relative ml-auto" : "absolute right-2.5 top-1.5"} /> : null}
            </>
          );
          const className = cn(
            "relative transition-colors duration-200",
            open ? SIDEBAR.entry.app : "flex h-[52px] shrink-0 flex-col items-center justify-center gap-1 rounded-field",
            active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          );
          return reachable(item.href) ? (
            <Link key={item.href} href={item.href} data-nav={item.href} className={className} aria-current={active ? "page" : undefined}>
              {content}
            </Link>
          ) : (
            <span key={item.href} className={cn(className, "cursor-default opacity-45 hover:text-muted-foreground")} title="Built in a later slice">
              {content}
            </span>
          );
        })}
        {open && recents.length > 0 ? (
          <div className="mt-4 flex min-h-0 flex-1 flex-col">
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
        <div className={cn("mt-auto flex shrink-0 pt-2", open ? "" : "justify-center")}>
          <AccountMenu {...menu} expanded={open} />
        </div>
      </nav>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col md:py-2 md:pr-2">
        {/* Top bar (phone) */}
        <header inert={quiet} className={cn("flex h-14 items-center justify-between px-4 transition-opacity duration-300 md:hidden", quiet && "opacity-35")}>
          <Link href={home} aria-label={homeLabel} className="inline-flex h-10 items-center gap-2.5 rounded-full text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring">
            <BrandWordmark className="h-[15px] w-auto shrink-0" />
            {badge ? <BrandBadge label={badge} /> : null}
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
          inert={quiet}
          className={cn("fixed inset-x-3 bottom-3 z-40 flex h-16 items-center justify-around rounded-sheet border border-hairline bg-popover/90 px-2 shadow-float backdrop-blur-xl transition-opacity duration-300 md:hidden", quiet && "opacity-0")}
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
