"use client";

import type { Accounts } from "@livepeer/api-client";
import { can, seesBalance } from "@livepeer/api-client/workspaces";
import { Popover, PopoverClose, PopoverContent, PopoverTrigger, RollingNumber, SIDEBAR, cn, useTheme } from "@livepeer/ui";
import { Check, Coins, LogIn, LogOut, Moon, Server, Settings2, Sun, UserRound, Wallet, type LucideIcon } from "lucide-react";
import { useState, useTransition, type ReactNode } from "react";

import { useAccountBase } from "../settings/account-base";
import { ROLE_LABEL, WorkspaceMark } from "../workspace/shared";
import { useAppAvailable } from "./app-available";
import { useCredits } from "./credits";
import { useLink } from "./link";
import { balanceOf, useMoney, type MoneyShown } from "./money";
import { useSignInDoor } from "./sign-in-door";

export interface Account {
  name: string;
  email: string | null;
  role: "user" | "operator";
}

/** The accounts the person can work in, and how to move between them. Null where the provider has no workspaces. */
export interface AccountSwitching {
  accounts: Pick<Accounts, "current" | "accounts">;
  /** Invitations waiting for the person, each with where it is answered. */
  invitations: ReadonlyArray<{ id: string; workspace_name: string; invited_by_name: string; href: string }>;
  switchAccount: (accountId: string) => Promise<void>;
}

/** The gateway someone is on, where they chose it. Their corner names it, and Settings changes it. */
export interface AccountGateway {
  name: string;
  offline: boolean;
  /** Someone has just come in, which their mark says once. */
  arrived: boolean;
  /** The one being switched to, once it has answered, so the corner changes with the menu. */
  ahead?: { credits: number | null; money: MoneyShown } | null;
}

export interface AccountMenuProps {
  /** The signed-in person, or null for a guest. */
  account: Account | null;
  switching: AccountSwitching | null;
  /** Shows the name and balance beside the avatar (the open sidebar). */
  expanded?: boolean;
  /** Where the sign-out form posts. */
  signOutAction: string;
  signInHref: string;
  /** Whether this person may open the console. This menu is the only way there from Studio. */
  consoleAvailable: boolean;
  /** Null where there is one gateway and nobody has to know it. */
  gateway?: AccountGateway | null;
  /** Pages with no room in the phone's tab bar, listed here above Settings. */
  more?: ReadonlyArray<{ href: string; label: string; icon: LucideIcon }>;
  side?: "top" | "bottom";
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase() || "?";
}

function Avatar({ account, className }: { account: Account | null; className?: string }) {
  return (
    <span className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-secondary text-[12px] font-semibold text-secondary-foreground ring-1 ring-hairline", className)}>
      {account ? initials(account.name) : <UserRound className="size-[55%]" strokeWidth={1.75} aria-hidden />}
    </span>
  );
}

/**
 * Every row in the menu has the same shape: a 28px slot on the left, then the words. An account's mark fills
 * the slot and an icon sits in the middle of it, so marks, icons and labels each keep to one column.
 */
const ROW = "flex h-9 w-full items-center gap-2.5 rounded-field px-2 text-left text-body text-foreground transition-colors duration-150 hover:bg-hover";
const SLOT = "size-7 text-[11px]";

function Lead({ icon: Icon }: { icon: LucideIcon }) {
  return (
    <span aria-hidden className="flex size-7 shrink-0 items-center justify-center text-muted-foreground">
      <Icon className="size-4" strokeWidth={1.75} />
    </span>
  );
}

function Item({ href, icon, children }: { href: string; icon: LucideIcon; children: ReactNode }) {
  const Link = useLink();
  return (
    <PopoverClose asChild>
      <Link href={href} className={ROW}>
        <Lead icon={icon} />
        {children}
      </Link>
    </PopoverClose>
  );
}

/** Who is signed in, with a line under their name. */
function Who({ account, children }: { account: Account | null; children: ReactNode }) {
  return (
    <div className="flex min-h-11 items-center gap-2.5 px-2 py-1">
      <Avatar account={account} className={SLOT} />
      <div className="min-w-0">
        <p className="truncate text-body font-medium leading-[18px]">{account?.name ?? "Guest"}</p>
        <p className="flex min-w-0 items-center gap-1 text-[11px] leading-[15px] text-subtle-foreground">{children}</p>
      </div>
    </div>
  );
}

/** What is left in the account in use. */
function Left() {
  const { credits } = useCredits();
  const { ownerPays, balance } = useMoney();
  return (
    <span className="flex items-center gap-1 font-mono">
      {ownerPays ? null : <Coins className="size-3" aria-hidden />}
      <RollingNumber value={credits} format={balance} /> {ownerPays ? "left" : "credits"}
    </span>
  );
}

const RULE = <div className="my-1 h-px bg-hairline" />;

/**
 * The account, at the foot of the sidebar: who you are, your credits, and the way to plans,
 * settings and sign-out. A guest gets the same place, with a way to sign in.
 */
export function AccountMenu({ account, switching, expanded = false, signOutAction, signInHref, consoleAvailable, gateway = null, more = [], side = "top" }: AccountMenuProps) {
  const app = useAppAvailable();
  const settings = useAccountBase();
  const { credits } = useCredits();
  const { ownerPays, balance } = useMoney();
  const { resolved, setPreference } = useTheme();
  const name = account?.name ?? "Guest";
  const Link = useLink();
  const door = useSignInDoor();
  const [open, setOpen] = useState(false);
  const ahead = gateway?.ahead ?? null;
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const current = switching?.accounts.accounts.find((entry) => entry.id === switching.accounts.current) ?? null;
  const all = switching?.accounts.accounts ?? [];
  /** Only in their own workspace, still under their own name, and so with nothing to tell apart. */
  const plain = all.length === 1 && all[0]!.name === name;
  const balanceShown = !current || seesBalance(current);
  // Under their own name there is nothing to add to it.
  const workingIn = current && current.kind === "workspace" && current.name !== name ? current.name : null;

  const switchTo = (accountId: string) => {
    if (!switching || accountId === switching.accounts.current) return setOpen(false);
    setSwitchingTo(accountId);
    startTransition(async () => {
      await switching.switchAccount(accountId);
      setSwitchingTo(null);
      setOpen(false);
    });
  };

  // A page that asks someone to sign in itself is asked to. From anywhere else it is a link.
  const signIn = (className: string, children: ReactNode) =>
    door?.here ? (
      <button type="button" className={className} onClick={() => { setOpen(false); door.ask("enter"); }}>{children}</button>
    ) : (
      <a href={signInHref} className={className}>{children}</a>
    );

  const menu = (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-account-corner
          aria-label={gateway ? `Account: ${name}, on ${gateway.name}${gateway.offline ? ", which is offline" : ""}` : `Account: ${name}`}
          className={cn(
            "flex items-center gap-2.5 rounded-full text-left transition-[background-color,transform] duration-200 ease-out-expo hover:bg-hover active:scale-[0.98] data-[state=open]:bg-hover",
            expanded && !(door && !account) ? "w-full py-1.5 pl-1 pr-3" : "p-1",
          )}
        >
          <Avatar account={account} className={cn(expanded && SIDEBAR.mark, gateway?.arrived && "animate-settle")} />
          {expanded && !(door && !account) ? (
            <span className={cn("min-w-0 flex-1 overflow-hidden", SIDEBAR.words)}>
              <span className={SIDEBAR.name}>{name}</span>
              <span className={cn("flex items-center gap-1 font-mono", SIDEBAR.under)}>
                {account ? (
                  <>
                    {gateway ? <span className={cn("size-[7px] shrink-0 rounded-full transition-colors duration-400", gateway.offline ? "bg-destructive" : "bg-brand-fill")} aria-hidden /> : null}
                    {gateway ? <span className="min-w-0 truncate font-sans text-[12px]">{gateway.name} ·</span> : null}
                    {gateway?.offline ? <span className="font-sans text-[12px]">Offline</span> : <>
                    {workingIn ? <span className="min-w-0 truncate font-sans text-[12px]">{workingIn}{balanceShown ? " ·" : ""}</span> : null}
                    {balanceShown ? <>
                    {(ahead?.money.ownerPays ?? ownerPays) ? null : <Coins className="size-3 shrink-0" aria-hidden />}
                    <RollingNumber value={ahead?.credits ?? credits} format={ahead ? (value) => balanceOf(value, ahead.money) : balance} />
                    </> : workingIn ? null : <span className="font-sans text-[12px]">{ROLE_LABEL[current.role]}</span>}
                    </>}
                  </>
                ) : (
                  "Not signed in"
                )}
              </span>
            </span>
          ) : null}
        </button>
      </PopoverTrigger>
      <PopoverContent side={side} align="start" className="w-[272px]">
        {account && switching ? (
          <>
            {/* Someone with only their own workspace has nothing to choose, so their name and balance say it all. */}
            {plain ? (
              <Who account={account}><Left /></Who>
            ) : (
              <>
                <Who account={account}><span className="truncate">{account.email}</span></Who>
                {RULE}
                {all.length > 1 ? <p className="px-2 pb-1 pt-1.5 text-[11px] leading-[15px] text-subtle-foreground">Workspaces</p> : null}
                <ul aria-label="Workspaces">
                  {all.map((entry) => {
                    const selected = entry.id === switching.accounts.current;
                    const words = (
                      <>
                        <WorkspaceMark name={entry.name} className={SLOT} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate font-medium leading-[18px]">{entry.name}</span>
                          <span className="block truncate text-[11px] leading-[15px] text-subtle-foreground">{entry.status === "paused" ? "Suspended" : <>
                            {entry.member_count > 1 ? `${entry.member_count} people` : "Just you"}
                            {/* Only where they are working: that is the money they are about to spend, and nobody picks a workspace by what is in it. */}
                            {/* Someone with a limit is told what they may still spend, since that is what stops them first. */}
                            {!selected ? null : entry.limit_left !== undefined ? ` · ${balance(entry.limit_left)} ${ownerPays ? "left this month" : "credits left"}` : seesBalance(entry) ? <span className={cn(entry.low && "text-caution")}>{` · ${balance(credits)} ${ownerPays ? "left" : Math.floor(credits) === 1 ? "credit" : "credits"}`}</span> : null}
                          </>}</span>
                        </span>
                      </>
                    );
                    return (
                      <li key={entry.id}>
                        {all.length === 1 ? (
                          <div className="flex h-11 items-center gap-2.5 px-2 text-body">{words}</div>
                        ) : (
                          <button type="button" aria-current={selected ? "true" : undefined} disabled={pending} onClick={() => switchTo(entry.id)} className={cn(ROW, "h-11", switchingTo === entry.id && "opacity-60")}>
                            {words}
                            <Check className={cn("size-3.5 shrink-0 text-foreground", selected ? "opacity-100" : "opacity-0")} strokeWidth={2.25} aria-hidden />
                          </button>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
            {switching.invitations.map((invitation) => (
              <PopoverClose asChild key={invitation.id}>
                <Link href={invitation.href} className={cn(ROW, "h-11")}>
                  {/* Dashed: a workspace you don't belong to yet. */}
                  <span aria-hidden className={cn(SLOT, "inline-flex shrink-0 items-center justify-center rounded-[9px] border border-dashed border-input font-semibold text-muted-foreground")}>
                    {invitation.workspace_name.trim()[0]?.toUpperCase() ?? "?"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium leading-[18px]">{invitation.workspace_name}</span>
                    <span className="block truncate text-[11px] leading-[15px] text-subtle-foreground">Invited by {invitation.invited_by_name}</span>
                  </span>
                  <span className="inline-flex h-6 shrink-0 items-center rounded-full bg-secondary px-2.5 text-[11px] font-medium text-secondary-foreground">Join</span>
                </Link>
              </PopoverClose>
            ))}
          </>
        ) : (
          <Who account={account}>{account ? <Left /> : app ? "Sign in to generate and save your work" : "Sign in to make a key"}</Who>
        )}

        {more.length > 0 ? (
          <>
            {RULE}
            {more.map((item) => <Item key={item.href} href={item.href} icon={item.icon}>{item.label}</Item>)}
          </>
        ) : null}

        {account ? (
          <>
            {RULE}
            {/* One page holds both, so one row leads to it. A member has no part in the money. */}
            {!balanceShown ? null : <Item href={`${settings}/plan`} icon={ownerPays ? Wallet : Coins}>{ownerPays ? "Budget" : !current || can(current.role, "manage_billing") ? "Plan and credits" : "Plan"}</Item>}
            <Item href={settings} icon={Settings2}>Settings</Item>
            {/* While its gateway is offline there is no console to open. */}
            {consoleAvailable && !gateway?.offline ? <Item href="/console" icon={Server}>Gateway console</Item> : null}
          </>
        ) : null}

        {RULE}
        {/* Leaving and the theme share the last row: the theme is a glance-and-tap control, not a destination. */}
        <div className="flex items-center gap-1">
          {account ? (
            <form action={signOutAction} method="post" className="min-w-0 flex-1">
              <button type="submit" className={ROW}>
                <Lead icon={LogOut} />
                Sign out
              </button>
            </form>
          ) : (
            signIn(cn(ROW, "min-w-0 flex-1"), <><Lead icon={LogIn} />Sign in or sign up</>)
          )}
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

  // Where a guest can look around, the way in is in plain sight and not a step inside the menu.
  if (!door || account || (side === "top" && !expanded)) return menu;
  return (
    <div className={cn("flex min-w-0 items-center gap-1", expanded && "w-full")}>
      {signIn(
        cn("inline-flex h-10 items-center justify-center rounded-full bg-active px-4 text-[13px] font-medium text-foreground transition-[background-color,scale] duration-200 ease-out-expo hover:bg-hover active:scale-[0.97]", expanded && "min-w-0 flex-1"),
        <>Sign in<span className={cn(!expanded && "max-sm:sr-only")}>&nbsp;or sign up</span></>,
      )}
      {menu}
    </div>
  );
}
