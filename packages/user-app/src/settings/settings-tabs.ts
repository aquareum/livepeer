const TABS = [
  { href: "/settings", label: "Profile" },
  { href: "/settings/general", label: "General" },
  { href: "/settings/privacy", label: "Privacy" },
  { href: "/settings/plan", label: "Plan and credits" },
  { href: "/settings/usage", label: "Usage" },
];

/** In a workspace, its own tab sits with the things that are the workspace's: before the plan and usage. */
const WORKSPACE_TAB = { href: "/settings/workspace", label: "Workspace" };

/** Where the account is signed in: its browsers, and its phones where the instance serves the app on them. */
const DEVICES_TAB = { href: "/settings/devices", label: "Devices" };

/** What the agent remembers across conversations. It belongs to the app, so an instance without one has no such tab. */
const MEMORY_TAB = { href: "/settings/memory", label: "Memory" };

/** The Settings tabs for an account on an instance. */
export function settingsTabs({ workspace, app }: { workspace: boolean; app: boolean }) {
  return [...TABS.slice(0, 3), ...(app ? [MEMORY_TAB] : []), ...(workspace ? [WORKSPACE_TAB] : []), ...TABS.slice(3), DEVICES_TAB];
}
