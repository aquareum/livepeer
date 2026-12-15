import { Activity, BarChart3, Building2, Flag, House, Landmark, Settings2, Tags, Terminal, Users, type LucideIcon } from "lucide-react";

/** The pages that are entries in the admin's sidebar. The rest are tabs of one of these. */
const ENTRIES = {
  home: { label: "Home", icon: House },
  api: { label: "API", icon: Terminal },
  usage: { label: "Usage", icon: BarChart3 },
  jobs: { label: "Jobs", icon: Activity },
  customers: { label: "Customers", icon: Users },
  workspaces: { label: "Workspaces", icon: Building2 },
  reports: { label: "Reports", icon: Flag },
  pricing: { label: "Pricing and plans", icon: Tags },
  finance: { label: "Finance", icon: Landmark },
  settings: { label: "Settings", icon: Settings2 },
} satisfies Record<string, { label: string; icon: LucideIcon }>;

export type AdminEntry = keyof typeof ENTRIES;

/** An entry the instance serves to whoever is signed in, and where it is. */
export interface AdminNavItem {
  page: AdminEntry;
  href: string;
}

export const entryOf = (page: AdminEntry): { label: string; icon: LucideIcon } => ENTRIES[page];

/** Whether the page on screen belongs to an entry. Home is the one whose address every other page starts with. */
export function isCurrent(pathname: string, { page, href }: AdminNavItem): boolean {
  return pathname === href || (page !== "home" && pathname.startsWith(`${href}/`));
}

/** The tab a page belongs to: a page under a tab, such as one model's, is that tab's. */
export function currentTab(pathname: string, tabs: ReadonlyArray<{ href: string }>): string {
  const under = tabs.filter((tab) => pathname === tab.href || pathname.startsWith(`${tab.href}/`));
  return under.sort((a, b) => b.href.length - a.href.length)[0]?.href ?? "";
}
