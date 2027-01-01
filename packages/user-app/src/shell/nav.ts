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
/** Keys, the catalogue and the rest, as tabs of one page. Where there is no Studio. */
const API: NavItem = { href: "/developers", label: "API", icon: Terminal, primary: false };
/** In Studio it is one of Studio's own pages, for everyone, an owner included: each sees their own keys there, and runs everyone's in the console. */
const STUDIO_API: NavItem = { ...API, href: "/studio/api" };
const USAGE: NavItem = { href: "/settings/usage", label: "Usage", icon: BarChart3, primary: true };

/**
 * The sidebar's items, from what the instance serves: places inside Studio and nothing else. The last is the API
 * view where customers sign in. Where the console is everyone's it has that view, and the way there is in the
 * account menu. With no app there is only the API view and what it cost.
 */
export function navItems(features: { app: boolean; characters: boolean; connect: boolean; developers: boolean }): NavItem[] {
  const connect = features.connect ? [CONNECT] : [];
  if (!features.app) return [...connect.map((item) => ({ ...item, primary: true })), ...(features.developers ? [{ ...API, primary: true }] : []), USAGE];
  return [...APP.filter((item) => item.href !== "/studio/characters" || features.characters), ...connect, ...(features.developers ? [STUDIO_API] : [])];
}

/** Whether a page belongs to an item. */
export function isActive(pathname: string, href: string): boolean {
  if (href === "/studio") return pathname === href || pathname.startsWith("/studio/chat/");
  // The playground and the models are the instance's own pages, and part of the same place.
  if (href === STUDIO_API.href && isActive(pathname, API.href)) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}
