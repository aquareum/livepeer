import { Activity, Bell, Blocks, Building2, CirclePlay, Cpu, CreditCard, FileText, Flag, History, House, MessageCircle, Plug, ReceiptText, ServerCog, Settings2, Tags, Terminal, Users, UsersRound, Wallet, type LucideIcon } from "lucide-react";

/** The group everyone starts from. It comes first and has no heading on screen, only a name for a screen reader. */
const MAIN = "Main";

/** The sidebar's groups, in order. */
const GROUPS = [MAIN, "Build", "Money", "Network", "Instance"] as const;

/** Every page of the admin: its name, its mark and the group it is listed in. */
const ENTRIES = {
  home: { label: "Home", icon: House, group: MAIN },
  chat: { label: "Chat", icon: MessageCircle, group: MAIN },
  customers: { label: "Customers", icon: Users, group: MAIN },
  workspaces: { label: "Workspaces", icon: Building2, group: MAIN },
  jobs: { label: "Jobs", icon: Activity, group: MAIN },
  reports: { label: "Reports", icon: Flag, group: MAIN },
  connect: { label: "Connect", icon: Plug, group: "Build" },
  api: { label: "API", icon: Terminal, group: "Build" },
  playground: { label: "Playground", icon: CirclePlay, group: "Build" },
  pricing: { label: "Pricing and plans", icon: Tags, group: "Money" },
  billing: { label: "Billing", icon: CreditCard, group: "Money" },
  costs: { label: "Costs", icon: ReceiptText, group: "Money" },
  funding: { label: "Funding", icon: Wallet, group: "Money" },
  statements: { label: "Statements", icon: FileText, group: "Money" },
  models: { label: "Models", icon: Blocks, group: "Network" },
  compute: { label: "Compute", icon: Cpu, group: "Network" },
  settings: { label: "Settings", icon: Settings2, group: "Instance" },
  team: { label: "Team", icon: UsersRound, group: "Instance" },
  activity: { label: "Activity", icon: History, group: "Instance" },
  alerts: { label: "Alerts", icon: Bell, group: "Instance" },
  system: { label: "System", icon: ServerCog, group: "Instance" },
} satisfies Record<string, { label: string; icon: LucideIcon; group: (typeof GROUPS)[number] }>;

export type AdminEntry = keyof typeof ENTRIES;

/** An entry the instance serves to whoever is signed in, and where it is. */
export interface AdminNavItem {
  page: AdminEntry;
  href: string;
  /** The address of a page opened from this one, with no entry of its own. */
  within?: string;
}

export const entryOf = (page: AdminEntry): { label: string; icon: LucideIcon } => ENTRIES[page];

export interface AdminNavGroup {
  /** What the group is called, to a screen reader and in its heading. */
  group: string;
  /** Whether its name is also written above it. */
  headed: boolean;
  items: AdminNavItem[];
}

/** The entries under their groups, leaving out a group with nothing in it. */
export const grouped = (nav: ReadonlyArray<AdminNavItem>): AdminNavGroup[] =>
  GROUPS.map((group) => ({ group, headed: group !== MAIN, items: nav.filter((item) => ENTRIES[item.page].group === group) })).filter(({ items }) => items.length > 0);

/**
 * The groups in rows, for a phone's list. The first is the width of the list, as it has no heading to line up with one beside it, and
 * so is the last, for Close to take the place its names leave. Those between are in pairs. Of an odd number, the one
 * whose names fill two columns has a row to itself.
 */
export function rowsOf(groups: ReadonlyArray<AdminNavGroup>): Array<{ group: AdminNavGroup; wide: boolean }> {
  const between = groups.slice(1, -1);
  const even = between.filter(({ items }) => items.length % 2 === 0).sort((a, b) => b.items.length - a.items.length)[0];
  const alone = between.length % 2 === 1 ? (even ?? between.at(-1)) : undefined;
  return [
    ...groups.slice(0, 1).map((group) => ({ group, wide: true })),
    ...between.filter((group) => group !== alone).map((group) => ({ group, wide: false })),
    ...(alone ? [{ group: alone, wide: true }] : []),
    ...groups.slice(1).slice(-1).map((group) => ({ group, wide: true })),
  ];
}

/** Whether the page on screen belongs to an entry. Home is the one whose address every other page starts with. */
export function isCurrent(pathname: string, { page, href, within }: AdminNavItem): boolean {
  return pathname === href || (page !== "home" && pathname.startsWith(`${href}/`)) || (within !== undefined && pathname.startsWith(`${within}/`));
}

/** What someone looks at away from their desk: how it is going, somewhere to ask, and what is running. */
const NEAREST: ReadonlyArray<AdminEntry> = ["home", "chat", "jobs"];

/**
 * What a phone's bar holds: every page where four or fewer are served, and otherwise three, with Menu beside them for
 * the rest. One of the three that isn't served gives its place to the first page that is.
 */
export function phoneBar(nav: ReadonlyArray<AdminNavItem>): { near: AdminNavItem[]; menu: boolean } {
  if (nav.length <= 4) return { near: [...nav], menu: false };
  const near = nav.filter(({ page }) => NEAREST.includes(page));
  const others = nav.filter(({ page }) => !NEAREST.includes(page));
  return { near: [...near, ...others.slice(0, 3 - near.length)], menu: true };
}
