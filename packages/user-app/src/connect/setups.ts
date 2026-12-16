/** One thing to do, with what to copy or open to do it. */
export interface SetupStep {
  text: string;
  code?: string;
  link?: { label: string; href: string };
}

/** How one agent is connected. */
export interface AgentSetup {
  id: string;
  name: string;
  steps: SetupStep[];
  /** The steps are different ways to do it, not one after another. */
  eitherWay?: boolean;
  /** It connects from its own servers, so it can't reach an instance that is only on someone's computer or network. */
  fromTheInternet?: boolean;
}

/** What an agent lists the instance as: its name, in letters every agent takes. */
export const serverName = (instanceName: string): string => instanceName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "video";

/** Whether an address can be reached from the internet, as far as it says itself. Agents also refuse one that isn't https. */
export function onTheInternet(origin: string): boolean {
  const { protocol, hostname } = new URL(origin);
  return protocol === "https:" && hostname.includes(".") && !/^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|\.(local|localhost|internal|test)$/.test(hostname);
}

/**
 * Each agent's own way in, from its documentation (`docs/agents.md` says which page, and when it was read). Every
 * one signs the person in through their browser, so none of them is given a key.
 */
export function agentSetups({ server, instanceName }: { server: string; instanceName: string }): AgentSetup[] {
  const name = serverName(instanceName);
  // Grok Build was called Cursor, and its install links still are.
  const grok = new URLSearchParams({ name, config: btoa(JSON.stringify({ url: server })) });
  const code = encodeURIComponent(JSON.stringify({ name, type: "http", url: server }));
  return [
    {
      id: "claude-code",
      name: "Claude Code",
      steps: [
        { text: "Run this in your terminal.", code: `claude mcp add --transport http --scope user ${name} ${server}` },
        { text: "Sign in. Your browser opens.", code: `claude mcp login ${name}` },
      ],
    },
    {
      id: "claude",
      name: "Claude",
      fromTheInternet: true,
      steps: [
        { text: "Open Claude’s connectors. On a Team or Enterprise plan, an owner does this in organization settings.", link: { label: "Open Claude", href: "https://claude.ai/customize/connectors" } },
        { text: "Choose Add, then Add custom connector, and paste this address.", code: server },
        { text: "Choose Connect, and sign in." },
      ],
    },
    {
      id: "grok-build",
      name: "Grok Build",
      eitherWay: true,
      steps: [
        { text: "In the desktop app, install it and sign in when asked.", link: { label: "Add to Grok Build", href: `cursor://anysphere.cursor-deeplink/mcp/install?${grok}` } },
        { text: "In the terminal, run this. Your browser opens to sign in when Grok Build first uses it.", code: `grok mcp add --transport http ${name} ${server}` },
      ],
    },
    {
      id: "codex",
      name: "Codex",
      steps: [
        { text: "Run this in your terminal.", code: `codex mcp add ${name} --url ${server}` },
        { text: "Sign in. Your browser opens.", code: `codex mcp login ${name}` },
      ],
    },
    {
      id: "chatgpt",
      name: "ChatGPT",
      fromTheInternet: true,
      steps: [
        { text: "Open ChatGPT’s plugins, choose +, then Add custom MCP server.", link: { label: "Open ChatGPT", href: "https://chatgpt.com/plugins" } },
        { text: `Name it ${instanceName}, paste this address as the server URL, and choose OAuth.`, code: server },
        { text: "Create it, install it, and sign in." },
      ],
    },
    {
      id: "vs-code",
      name: "VS Code",
      steps: [{ text: "Add it to VS Code.", link: { label: "Add to VS Code", href: `vscode:mcp/install?${code}` } }, { text: "Choose Install, and sign in when VS Code asks." }],
    },
    {
      id: "other",
      name: "Other",
      eitherWay: true,
      steps: [
        { text: "Any agent that speaks MCP can connect. Give it this address, and sign in when it asks.", code: server },
        { text: "If it can’t open a browser, as on a server, send an API key instead.", code: JSON.stringify({ mcpServers: { [name]: { type: "http", url: server, headers: { Authorization: "Bearer YOUR_API_KEY" } } } }, null, 2) },
      ],
    },
  ];
}
