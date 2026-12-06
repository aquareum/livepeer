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

/** The Settings tabs for an account on an instance. */
export function settingsTabs({ workspace }: { workspace: boolean }) {
  return [...(workspace ? [...TABS.slice(0, 3), WORKSPACE_TAB, ...TABS.slice(3)] : TABS), DEVICES_TAB];
}
