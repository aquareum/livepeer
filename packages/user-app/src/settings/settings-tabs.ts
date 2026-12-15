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

/** Where the instance's owner pays, a person has a budget and nothing to buy. */
const BUDGET_TAB = { href: "/settings/plan", label: "Budget" };

/** The Settings tabs for an account on an instance. A person's usage is the admin's own page where the admin is theirs. */
export function settingsTabs({ workspace, app, ownerPays, usage }: { workspace: boolean; app: boolean; ownerPays: boolean; usage: boolean }) {
  const [plan, used] = TABS.slice(3) as [(typeof TABS)[number], (typeof TABS)[number]];
  return [...TABS.slice(0, 3), ...(app ? [MEMORY_TAB] : []), ...(workspace ? [WORKSPACE_TAB] : []), ownerPays ? BUDGET_TAB : plan, ...(usage ? [used] : []), DEVICES_TAB];
}
