"use client";

import { Page, TabNav } from "@livepeer/ui";
import type { ReactNode } from "react";

import { useAppAvailable } from "../shell/app-available";
import { useLink } from "../shell/link";

const TABS = [
  { href: "/developers", label: "Overview" },
  { href: "/developers/keys", label: "Keys" },
  { href: "/developers/models", label: "Models" },
  { href: "/developers/playground", label: "Playground" },
  { href: "/developers/examples", label: "Examples" },
];

/** The instance surfaces this section documents. */
export interface DeveloperSurfaces {
  api: boolean;
  mcp: boolean;
}

function describe({ api, mcp }: DeveloperSurfaces): string {
  if (api && mcp) return "Everything the app does is in the API and the MCP server, so your code or an agent can do it too.";
  return api ? "Everything the app does is in the API, so your own code can do it too." : "Everything the app does is in the MCP server, so an agent can do it too.";
}

/** What the service is, for an instance where it is the whole product. */
export function describeService({ api, mcp }: DeveloperSurfaces): string {
  if (api && mcp) return "Generate, edit and understand video from your own code, or connect an agent to do it.";
  return api ? "Generate, edit and understand video from your own code." : "Connect an agent to generate, edit and understand video.";
}

/** With no app each page stands under its own name, and says in a line what it is for. */
const STANDALONE: Record<string, (surfaces: DeveloperSurfaces) => string> = {
  "/developers": describeService,
  "/developers/keys": () => "A key acts as you. It spends your credits.",
  "/developers/models": () => "What the network offers through this instance right now, and what each run costs.",
  "/developers/playground": () => "Try a request, then copy the code that makes it.",
  "/developers/examples": () => "Starting points for the real-time API.",
};

export interface DevelopersLayoutProps {
  current: string;
  available: ReadonlyArray<string>;
  surfaces: DeveloperSurfaces;
  /** A title in place of the page's own, where there is no app. The Overview uses it to greet a visitor. */
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}

/**
 * The frame of a developer page. Inside the user app the pages are tabs of one Developers section. With no
 * app the sidebar lists them, so the row of tabs is dropped and each page carries its own title.
 */
export function DevelopersLayout({ current, available, surfaces, title, actions, children }: DevelopersLayoutProps) {
  const Link = useLink();
  if (!useAppAvailable()) {
    return (
      <Page title={title ?? TABS.find((tab) => tab.href === current)?.label ?? "Developers"} description={(STANDALONE[current] ?? describeService)(surfaces)} actions={actions}>
        {children}
      </Page>
    );
  }
  return (
    <Page
      title="Developers"
      description={describe(surfaces)}
      actions={actions}
      tabs={<TabNav label="Developers" tabs={TABS.filter((tab) => available.includes(tab.href))} current={current} Link={Link} />}
    >
      {children}
    </Page>
  );
}
