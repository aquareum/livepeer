import { Activity, Blocks, Building2, Cpu, CreditCard, Flag, House, KeyRound, ReceiptText, ServerCog, Settings2, Tags, Terminal, Users, UsersRound, Wallet, type LucideIcon } from "lucide-react";

/** The sidebar's groups, in order. */
const GROUPS = ["Operate", "Money", "Network", "Instance", "Build"] as const;

/** Every page of the admin: its name, its mark and the group it is listed in. */
const ENTRIES = {
  home: { label: "Home", icon: House, group: "Operate" },
  customers: { label: "Customers", icon: Users, group: "Operate" },
  workspaces: { label: "Workspaces", icon: Building2, group: "Operate" },
  jobs: { label: "Jobs", icon: Activity, group: "Operate" },
  reports: { label: "Reports", icon: Flag, group: "Operate" },
  pricing: { label: "Pricing and plans", icon: Tags, group: "Money" },
  billing: { label: "Billing", icon: CreditCard, group: "Money" },
  costs: { label: "Costs", icon: ReceiptText, group: "Money" },
  funding: { label: "Funding", icon: Wallet, group: "Money" },
  models: { label: "Models and services", icon: Blocks, group: "Network" },
  compute: { label: "Compute", icon: Cpu, group: "Network" },
  settings: { label: "Settings", icon: Settings2, group: "Instance" },
  team: { label: "Team", icon: UsersRound, group: "Instance" },
  keys: { label: "Keys", icon: KeyRound, group: "Instance" },
  system: { label: "System", icon: ServerCog, group: "Instance" },
  api: { label: "API", icon: Terminal, group: "Build" },
} satisfies Record<string, { label: string; icon: LucideIcon; group: (typeof GROUPS)[number] }>;

export type AdminEntry = keyof typeof ENTRIES;

/** An entry the instance serves to whoever is signed in, and where it is. */
export interface AdminNavItem {
  page: AdminEntry;
  href: string;
}

export const entryOf = (page: AdminEntry): { label: string; icon: LucideIcon } => ENTRIES[page];

/** The entries under their groups, leaving out a group with nothing in it. */
export const grouped = (nav: ReadonlyArray<AdminNavItem>): Array<{ group: string; items: AdminNavItem[] }> =>
  GROUPS.map((group) => ({ group, items: nav.filter((item) => ENTRIES[item.page].group === group) })).filter(({ items }) => items.length > 0);

/** Whether the page on screen belongs to an entry. Home is the one whose address every other page starts with. */
export function isCurrent(pathname: string, { page, href }: AdminNavItem): boolean {
  return pathname === href || (page !== "home" && pathname.startsWith(`${href}/`));
}

/** The tab a page belongs to: a page under a tab, such as one model's, is that tab's. */
export function currentTab(pathname: string, tabs: ReadonlyArray<{ href: string }>): string {
  const under = tabs.filter((tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`));
  return under.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? "";
}
