const TABS = [
  { href: "/settings", label: "Profile" },
  { href: "/settings/general", label: "General" },
  { href: "/settings/privacy", label: "Privacy" },
  { href: "/settings/plan", label: "Plan and credits" },
  { href: "/settings/usage", label: "Usage" },
];

/** Who is in the workspace. It sits with the things that are the workspace's: before the plan and usage. */
const PEOPLE_TAB = { href: "/settings/workspace", label: "People" };

/** Where the account is signed in: its browsers, and its phones where the instance serves the app on them. */
const DEVICES_TAB = { href: "/settings/devices", label: "Devices" };

/** In the console and on a developer portal: how the account is signed in to, what it confirms changes with, and where it is signed in. Studio keeps its Devices. */
const SECURITY_TAB = { href: "/settings/security", label: "Security" };

/** Where people choose the gateway they use. Last, since it is rarely changed. */
const GATEWAY_TAB = { href: "/settings/gateway", label: "Gateway" };

/** What the agent remembers across conversations. It belongs to the app, so an instance without one has no such tab. */
const MEMORY_TAB = { href: "/settings/memory", label: "Memory" };

/** Where the instance's owner pays, a person has a budget and nothing to buy. */
const BUDGET_TAB = { href: "/settings/plan", label: "Budget" };

/** The Settings tabs for an account on an instance. A person's usage is the admin's own page where the admin is theirs. */
export function settingsTabs({ workspace, balance, app, ownerPays, usage, security, gateway }: { workspace: boolean; /** Whether they are shown the money in it, which a member isn't. */ balance: boolean; app: boolean; ownerPays: boolean; usage: boolean; security: boolean; gateway: boolean }) {
  const [plan, used] = TABS.slice(3) as [(typeof TABS)[number], (typeof TABS)[number]];
  return [...TABS.slice(0, 3), ...(app ? [MEMORY_TAB] : []), ...(workspace ? [PEOPLE_TAB] : []), ...(balance ? [ownerPays ? BUDGET_TAB : plan] : []), ...(usage ? [used] : []), security ? SECURITY_TAB : DEVICES_TAB, ...(gateway ? [GATEWAY_TAB] : [])];
}
