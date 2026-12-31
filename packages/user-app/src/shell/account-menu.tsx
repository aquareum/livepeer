"use client";

import type { Accounts } from "@livepeer/api-client";
import { can } from "@livepeer/api-client/workspaces";
import { Button, Field, Input, Popover, PopoverClose, PopoverContent, PopoverTrigger, RollingNumber, Sheet, SIDEBAR, cn, useTheme } from "@livepeer/ui";
import { Check, ChevronRight, Coins, Globe, LogIn, LogOut, Moon, Plus, Settings2, Sun, UserRound, Users, Wallet, Wrench, type LucideIcon } from "lucide-react";
import { useState, useTransition, type FormEvent, type ReactNode } from "react";

import { useAccountBase } from "../settings/account-base";
import { ROLE_LABEL, WorkspaceMark, type Outcome } from "../workspace/shared";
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
  createWorkspace: (name: string) => Promise<Outcome>;
}

/** The gateway someone is on, where they chose it. It takes the console's row, and the rest is in a panel of its own. */
export interface AccountGateway {
  name: string;
  offline: boolean;
  /** Someone has just come in, which their mark says once. */
  arrived: boolean;
  /** The one being switched to, once it has answered, so the corner changes with the menu. */
  ahead?: { credits: number | null; money: MoneyShown } | null;
  panel: (menu: { back: () => void; close: () => void }) => ReactNode;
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
  const [atGateway, setAtGateway] = useState(false);
  const [creating, setCreating] = useState(false);
  const [workspaceName, setWorkspaceName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [switchingTo, setSwitchingTo] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const current = switching?.accounts.accounts.find((entry) => entry.id === switching.accounts.current) ?? null;
  const workspace = current?.kind === "workspace" ? current : null;

  const switchTo = (accountId: string) => {
    if (!switching || accountId === switching.accounts.current) return setOpen(false);
    setSwitchingTo(accountId);
    startTransition(async () => {
      await switching.switchAccount(accountId);
      setSwitchingTo(null);
      setOpen(false);
    });
  };

  const create = (event: FormEvent) => {
    event.preventDefault();
    if (!switching) return;
    setError(null);
    startTransition(async () => {
      // On success the action moves to the new workspace's settings, so only a refusal comes back.
      const result = await switching.createWorkspace(workspaceName);
      if (result && !result.ok) setError(result.error);
      else setCreating(false);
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
    <>
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (next) setAtGateway(false); }}>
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
                    {workspace ? <span className="min-w-0 truncate font-sans text-[12px]">{workspace.name} ·</span> : null}
                    {(ahead?.money.ownerPays ?? ownerPays) ? null : <Coins className="size-3 shrink-0" aria-hidden />}
                    <RollingNumber value={ahead?.credits ?? credits} format={ahead ? (value) => balanceOf(value, ahead.money) : balance} />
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
      <PopoverContent side={side} align="start" className={cn("transition-[width] duration-300 ease-out-expo", atGateway ? "w-[304px]" : "w-[272px]")}>
        {atGateway && gateway ? gateway.panel({ back: () => setAtGateway(false), close: () => setOpen(false) }) : (
        <>
        {account && switching ? (
          <>
            {/* The accounts are the top of the menu: the person's own first, so it also says who is signed in. */}
            <ul aria-label="Working in">
              {switching.accounts.accounts.map((entry) => {
                const selected = entry.id === switching.accounts.current;
                return (
                  <li key={entry.id}>
                    <button type="button" aria-current={selected ? "true" : undefined} disabled={pending} onClick={() => switchTo(entry.id)} className={cn(ROW, "h-11", switchingTo === entry.id && "opacity-60")}>
                      {entry.kind === "workspace" ? <WorkspaceMark name={entry.name} className={SLOT} /> : <Avatar account={account} className={SLOT} />}
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium leading-[18px]">{entry.name}</span>
                        <span className="block truncate text-[11px] leading-[15px] text-subtle-foreground">
                          {entry.kind === "workspace" ? `${ROLE_LABEL[entry.role]}${entry.status === "paused" ? " · Suspended" : ""}` : "Personal"}
                        </span>
                      </span>
                      <span className="font-mono text-[11px] tabular-nums text-muted-foreground">{balance(selected ? credits : entry.credits)}</span>
                      <Check className={cn("size-3.5 shrink-0 text-foreground", selected ? "opacity-100" : "opacity-0")} strokeWidth={2.25} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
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
            <button
              type="button"
              className={cn(ROW, "text-muted-foreground hover:text-foreground")}
              onClick={() => {
                setOpen(false);
                setError(null);
                setWorkspaceName("");
                setCreating(true);
              }}
            >
              <Lead icon={Plus} />
              Create workspace
            </button>
          </>
        ) : (
          <div className="flex min-h-11 items-center gap-2.5 px-2 py-1">
            <Avatar account={account} className={SLOT} />
            <div className="min-w-0">
              <p className="truncate text-body font-medium leading-[18px]">{name}</p>
              <p className="flex items-center gap-1 text-[11px] leading-[15px] text-subtle-foreground">
                {account ? (
                  <span className="flex items-center gap-1 font-mono">
                    {ownerPays ? null : <Coins className="size-3" aria-hidden />}
                    <RollingNumber value={credits} format={balance} /> {ownerPays ? "left" : "credits"}
                  </span>
                ) : (
                  app ? "Sign in to generate and save your work" : "Sign in to make a key"
                )}
              </p>
            </div>
          </div>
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
            {/* One page holds both, so one row leads to it. Only someone who can buy is offered credits by name. */}
            <Item href={`${settings}/plan`} icon={ownerPays ? Wallet : Coins}>{ownerPays ? "Budget" : !current || can(current.role, "manage_billing") ? "Plan and credits" : "Plan"}</Item>
            {workspace ? <Item href={`${settings}/workspace`} icon={Users}>Members</Item> : null}
            <Item href={settings} icon={Settings2}>Settings</Item>
            {consoleAvailable && !gateway ? <Item href="/console" icon={Wrench}>Console</Item> : null}
          </>
        ) : null}

        {gateway ? (
          <button type="button" className={ROW} onClick={() => setAtGateway(true)}>
            <Lead icon={Globe} />
            <span className="min-w-0 flex-1 truncate">Gateway, {gateway.name}</span>
            <ChevronRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          </button>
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
        </>
        )}
      </PopoverContent>
    </Popover>

    <Sheet
      open={creating}
      onOpenChange={setCreating}
      title="Create a workspace"
      description={app ? "A shared account for a team: one credit balance, one library, and a role for each person. Your personal account stays as it is." : "A shared account for a team: one credit balance, and a role for each person. Your personal account stays as it is."}
    >
      <form onSubmit={create} className="flex flex-col gap-4">
        <Field label="Name" hint="Usually your team's or company's name. You can change it later.">
          <Input value={workspaceName} onChange={(event) => setWorkspaceName(event.target.value)} placeholder="Northlight Studio" minLength={2} maxLength={48} autoFocus required />
        </Field>
        {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
        <Button type="submit" variant="primary" disabled={pending || workspaceName.trim().length < 2}>{pending ? "Creating…" : "Create workspace"}</Button>
      </form>
    </Sheet>
    </>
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
