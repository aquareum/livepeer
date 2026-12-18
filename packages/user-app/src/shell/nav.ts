import { BarChart3, Clapperboard, FolderOpen, MessageCircle, Plug, Terminal, Users, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the phone tab bar. */
  primary: boolean;
}

const APP: NavItem[] = [
  { href: "/studio", label: "Chat", icon: MessageCircle, primary: true },
  { href: "/studio/create", label: "Create", icon: Clapperboard, primary: true },
  { href: "/studio/characters", label: "Characters", icon: Users, primary: true },
  { href: "/studio/library", label: "Library", icon: FolderOpen, primary: true },
];

/** Putting the instance in an agent. Where the MCP server is on, whoever pays. */
const CONNECT: NavItem = { href: "/studio/connect", label: "Connect", icon: Plug, primary: false };
/** Keys, the catalogue and the rest, as tabs of one page. In the app for customers; elsewhere the admin has it. */
const API: NavItem = { href: "/developers", label: "API", icon: Terminal, primary: false };
const USAGE: NavItem = { href: "/settings/usage", label: "Usage", icon: BarChart3, primary: true };

/**
 * The sidebar's items, from what the instance serves: places inside Studio and nothing else. The last is the API
 * view where customers sign in. Where the console is everyone's it has that view, and the way there is in the
 * account menu. With no app there is only the API view and what it cost.
 */
export function navItems(features: { app: boolean; characters: boolean; connect: boolean; developers: boolean; admin: boolean }): NavItem[] {
  const connect = features.connect ? [CONNECT] : [];
  if (!features.app) return [...connect.map((item) => ({ ...item, primary: true })), ...(features.developers ? [{ ...API, primary: true }] : []), USAGE];
  return [...APP.filter((item) => item.href !== "/studio/characters" || features.characters), ...connect, ...(features.developers && !features.admin ? [API] : [])];
}

/** Whether a page belongs to an item. */
export function isActive(pathname: string, href: string): boolean {
  if (href === "/studio") return pathname === href || pathname.startsWith("/studio/chat/");
  return pathname === href || pathname.startsWith(`${href}/`);
}
