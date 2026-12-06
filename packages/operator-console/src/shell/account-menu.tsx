"use client";

import { OPERATOR_ROLE_COPY, type OperatorRole } from "@livepeer/api-client";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger, cn, useTheme } from "@livepeer/ui";
import { ArrowLeft, LogOut, Moon, Settings2, Sun, Terminal, type LucideIcon } from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import type { ConsoleLinkProps } from "./console-shell";

/** Who is signed in to the console. The name and email are the sign-in provider's, so they are shown, not edited. */
export interface ConsoleAccount {
  name: string;
  email: string | null;
}

export interface ConsoleAccountMenuProps {
  account: ConsoleAccount;
  role: OperatorRole;
  Link: ComponentType<ConsoleLinkProps>;
  /** Whether this instance has a user app to go back to. */
  appAvailable: boolean;
  /** Whether it has a developer console, which is where an operator makes a key and, with no app, where they go back to. */
  developersAvailable: boolean;
  /** Where the sign-out form posts. */
  signOutAction: string;
  /** Shows the name and role beside the mark (the sidebar); without it the mark stands alone (the phone bar). */
  expanded?: boolean;
  side?: "top" | "bottom";
  align?: "start" | "end";
}

/** Where signing out lands when there is no user app to land on: the way back in to the console. */
const SIGN_IN_AGAIN = "/sign-in?next=/operator";

const ROW = "flex h-9 w-full items-center gap-2.5 rounded-field px-2 text-left text-body text-foreground transition-colors duration-150 hover:bg-hover";

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase() || "?";
}

function Mark({ name, className }: { name: string; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-flex size-7 shrink-0 items-center justify-center rounded-full bg-secondary text-[11px] font-semibold text-secondary-foreground ring-1 ring-hairline", className)}>
      {initials(name)}
    </span>
  );
}

function Lead({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span aria-hidden className="flex size-7 shrink-0 items-center justify-center text-muted-foreground">
      <Icon className="size-4" strokeWidth={1.75} />
    </span>
  );
}

function Item({ Link, href, icon, children }: { Link: ComponentType<ConsoleLinkProps>; href: string; icon: LucideIcon; children: ReactNode }) {
  return (
    <PopoverClose asChild>
      <Link href={href} className={ROW}>
        <Lead icon={icon} />
        {children}
      </Link>
    </PopoverClose>
  );
}

const RULE = <div className="my-1 h-px bg-hairline" />;

/**
 * The console's account menu: who is signed in and as what, the way to their account settings and back to
 * the app where there is one, the theme, and sign-out. Leaving the team stays on Team, beside the role.
 */
export function ConsoleAccountMenu({ account, role, Link, appAvailable, developersAvailable, signOutAction, expanded = false, side = "top", align = "start" }: ConsoleAccountMenuProps) {
  const { resolved, setPreference } = useTheme();
  const roleName = OPERATOR_ROLE_COPY[role].name;
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Account: ${account.name}, ${roleName}`}
          className={cn(
            "flex shrink-0 items-center gap-2.5 rounded-full text-left transition-[background-color,transform] duration-200 ease-out-expo hover:bg-hover active:scale-[0.98] data-[state=open]:bg-hover",
            expanded ? "w-full p-1.5 pr-3" : "p-1",
          )}
        >
          <Mark name={account.name} />
          {expanded ? (
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[13px] font-medium leading-4 text-foreground">{account.name}</span>
              <span className="block truncate text-[11px] leading-[15px] text-subtle-foreground">{roleName}</span>
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent side={side} align={align} className="w-[264px]">
        <div className="flex min-h-11 items-center gap-2.5 px-2 py-1">
          <Mark name={account.name} />
          <div className="min-w-0">
            <p className="truncate text-body font-medium leading-[18px]">{account.name}</p>
            <p className="truncate text-[11px] leading-[15px] text-subtle-foreground">{account.email ?? "No email on this account"}</p>
          </div>
        </div>
        <p className="px-2 pb-1.5 pt-0.5 text-[11px] leading-4 text-subtle-foreground">
          <span className="font-medium text-muted-foreground">{roleName}.</span> {OPERATOR_ROLE_COPY[role].can}
        </p>

        {appAvailable || developersAvailable ? (
          <>
            {RULE}
            <Item Link={Link} href="/settings" icon={Settings2}>Account settings</Item>
            {appAvailable ? <Item Link={Link} href="/" icon={ArrowLeft}>Back to the app</Item> : <Item Link={Link} href="/developers" icon={Terminal}>Developer console</Item>}
          </>
        ) : null}

        {RULE}
        {/* Leaving and the theme share the last row, as in the app's own menu. */}
        <div className="flex items-center gap-1">
          <form action={signOutAction} method="post" className="min-w-0 flex-1">
            {appAvailable ? null : <input type="hidden" name="next" value={SIGN_IN_AGAIN} />}
            <button type="submit" className={ROW}>
              <Lead icon={LogOut} />
              Sign out
            </button>
          </form>
          <button
            type="button"
            aria-label={resolved === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            title={resolved === "dark" ? "Light theme" : "Dark theme"}
            onClick={() => setPreference(resolved === "dark" ? "light" : "dark")}
            className="flex size-9 shrink-0 items-center justify-center rounded-field text-muted-foreground transition-colors duration-150 hover:bg-hover hover:text-foreground"
          >
            {resolved === "dark" ? <Sun className="size-4" strokeWidth={1.75} /> : <Moon className="size-4" strokeWidth={1.75} />}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
