import { BarChart3, Clapperboard, FolderOpen, MessageCircle, Plug, Terminal, Users, Wrench, type LucideIcon } from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the phone tab bar. */
  primary: boolean;
}

const APP: NavItem[] = [
  { href: "/", label: "Chat", icon: MessageCircle, primary: true },
  { href: "/studio", label: "Studio", icon: Clapperboard, primary: true },
  { href: "/characters", label: "Characters", icon: Users, primary: true },
  { href: "/library", label: "Library", icon: FolderOpen, primary: true },
];

/** Putting the instance in an agent. Where the MCP server is on, whoever pays. */
const CONNECT: NavItem = { href: "/connect", label: "Connect", icon: Plug, primary: false };
/** Keys, the catalogue and the rest, as tabs of one page. In the app for customers; elsewhere the admin has it. */
const API: NavItem = { href: "/developers", label: "API", icon: Terminal, primary: false };
const ADMIN: NavItem = { href: "/console", label: "Console", icon: Wrench, primary: false };
const USAGE: NavItem = { href: "/settings/usage", label: "Usage", icon: BarChart3, primary: true };

/**
 * The sidebar's items, from what the instance serves. The last is the API view where customers sign in, or
 * the way to the admin where the admin is everyone's. With no app there is only the API view and what it cost.
 */
export function navItems(features: { app: boolean; characters: boolean; connect: boolean; developers: boolean; admin: boolean }): NavItem[] {
  const connect = features.connect ? [CONNECT] : [];
  if (!features.app) return [...connect.map((item) => ({ ...item, primary: true })), ...(features.developers ? [{ ...API, primary: true }] : []), USAGE];
  return [...APP.filter((item) => item.href !== "/characters" || features.characters), ...connect, ...(features.admin ? [ADMIN] : features.developers ? [API] : [])];
}

/** Whether a page belongs to an item. */
export function isActive(pathname: string, href: string): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/chat");
  return pathname === href || pathname.startsWith(`${href}/`);
}
