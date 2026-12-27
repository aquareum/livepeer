import { Activity, Bell, Blocks, Building2, CirclePlay, Cpu, CreditCard, Flag, History, House, Plug, ReceiptText, ServerCog, Settings2, Tags, Terminal, Users, UsersRound, Wallet, type LucideIcon } from "lucide-react";

/** The group everyone starts from. It comes first and has no heading on screen, only a name for a screen reader. */
const MAIN = "Main";

/** The sidebar's groups, in order. */
const GROUPS = [MAIN, "Build", "Money", "Network", "Instance"] as const;

/** Every page of the admin: its name, its mark and the group it is listed in. */
const ENTRIES = {
  home: { label: "Home", icon: House, group: MAIN },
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

/** Whether the page on screen belongs to an entry. Home is the one whose address every other page starts with. */
export function isCurrent(pathname: string, { page, href, within }: AdminNavItem): boolean {
  return pathname === href || (page !== "home" && pathname.startsWith(`${href}/`)) || (within !== undefined && pathname.startsWith(`${within}/`));
}

/** What someone looks at away from their desk: how it is going, what is running and what needs deciding. */
const NEAREST: ReadonlyArray<AdminEntry> = ["home", "jobs", "reports"];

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
