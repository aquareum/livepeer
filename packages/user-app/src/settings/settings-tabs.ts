const TABS = [
  { href: "/settings", label: "Profile" },
  { href: "/settings/general", label: "General" },
  { href: "/settings/privacy", label: "Privacy" },
  { href: "/settings/plan", label: "Plan and credits" },
  { href: "/settings/usage", label: "Usage" },
];

/** In a workspace, its own tab sits with the things that are the workspace's: before the plan and usage. */
const WORKSPACE_TAB = { href: "/settings/workspace", label: "Workspace" };

/** The phones signed in to the account. Shown only where the instance serves the app on phones. */
const DEVICES_TAB = { href: "/settings/devices", label: "Devices" };

/** The Settings tabs for an account on an instance. */
export function settingsTabs({ workspace, phones }: { workspace: boolean; phones: boolean }) {
  const tabs = workspace ? [...TABS.slice(0, 3), WORKSPACE_TAB, ...TABS.slice(3)] : TABS;
  return phones ? [...tabs, DEVICES_TAB] : tabs;
}
