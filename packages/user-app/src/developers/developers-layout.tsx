"use client";

import { Page, TabNav } from "@livepeer/ui";
import type { ReactNode } from "react";

import { useLink } from "../shell/link";
import { useApiViewBase } from "./api-view";

/** The API view's tabs, by the part of the address after the view's own. */
const TABS = [
  { page: "", label: "Overview" },
  { page: "/keys", label: "Keys" },
  { page: "/models", label: "Models and services" },
  { page: "/playground", label: "Playground" },
  { page: "/examples", label: "Examples" },
] as const;

export type ApiViewPage = (typeof TABS)[number]["page"];

/** The instance surfaces this section documents. */
export interface DeveloperSurfaces {
  api: boolean;
  mcp: boolean;
}

/** What the service is, in a line. */
export function describeService({ api, mcp }: DeveloperSurfaces): string {
  if (api && mcp) return "Generate, edit and understand video from your own code, or connect an agent to do it.";
  return api ? "Generate, edit and understand video from your own code." : "Connect an agent to generate, edit and understand video.";
}

export interface DevelopersLayoutProps {
  current: ApiViewPage;
  surfaces: DeveloperSurfaces;
  /** A title in place of "API". With no app the Overview uses it to greet a visitor. */
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}

/** The frame of the API view: one page, with each part of it a tab. The playground and the examples are API code. */
export function DevelopersLayout({ current, surfaces, title = "API", actions, children }: DevelopersLayoutProps) {
  const Link = useLink();
  const base = useApiViewBase();
  const tabs = TABS.filter((tab) => surfaces.api || (tab.page !== "/playground" && tab.page !== "/examples")).map((tab) => ({ href: `${base}${tab.page}`, label: tab.label }));
  return (
    <Page title={title} description={describeService(surfaces)} actions={actions} width="wide" tabs={<TabNav label="API" tabs={tabs} current={`${base}${current}`} Link={Link} />}>
      {children}
    </Page>
  );
}
