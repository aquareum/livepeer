import {
  BarChart3,
  Boxes,
  Clapperboard,
  Code2,
  FolderOpen,
  KeyRound,
  MessageCircle,
  SquarePlay,
  Terminal,
  Users,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  /** Shown in the phone tab bar. */
  primary: boolean;
}

export const NAV_ITEMS: NavItem[] = [
  { href: "/", label: "Chat", icon: MessageCircle, primary: true },
  { href: "/studio", label: "Studio", icon: Clapperboard, primary: true },
  { href: "/characters", label: "Characters", icon: Users, primary: true },
  { href: "/library", label: "Library", icon: FolderOpen, primary: true },
  { href: "/developers", label: "Developers", icon: Terminal, primary: false },
];

/**
 * The sidebar of an instance with no user app: the developer console's own pages in place of one Developers
 * item, and Usage, which lives in Settings. The phone's tab bar holds the first four; the rest sit in the
 * account menu.
 */
export const DEVELOPER_NAV_ITEMS: NavItem[] = [
  { href: "/developers", label: "Overview", icon: Terminal, primary: true },
  { href: "/developers/keys", label: "Keys", icon: KeyRound, primary: true },
  { href: "/developers/models", label: "Models", icon: Boxes, primary: true },
  { href: "/developers/playground", label: "Playground", icon: SquarePlay, primary: true },
  { href: "/developers/examples", label: "Examples", icon: Code2, primary: false },
  { href: "/settings/usage", label: "Usage", icon: BarChart3, primary: false },
];

/** The items an instance shows, from what it serves. `developerTabs` are the developer pages it has. */
export function navItems(features: { app: boolean; characters: boolean; developers: boolean }, developerTabs: ReadonlyArray<string>): NavItem[] {
  if (features.app) return NAV_ITEMS.filter((item) => (item.href !== "/characters" || features.characters) && (item.href !== "/developers" || features.developers));
  return DEVELOPER_NAV_ITEMS.filter((item) => !item.href.startsWith("/developers") || developerTabs.includes(item.href));
}

/** Whether a page belongs to an item. With no app the Overview is one page among its siblings, not their parent. */
export function isActive(pathname: string, href: string, app = true): boolean {
  if (href === "/") return pathname === "/" || pathname.startsWith("/chat");
  if (!app && href === "/developers") return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}
