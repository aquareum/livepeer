"use client";

import { Page, TabNav } from "@livepeer/ui";
import type { ReactNode } from "react";

import { useAppAvailable } from "../shell/app-available";
import { useLink } from "../shell/link";
import { useApiViewBase } from "./api-view";
import { describeService, type DeveloperSurfaces } from "./describe";

/** The API view's tabs, by the part of the address after the view's own. */
const TABS = [
  { page: "", label: "Keys" },
  { page: "/playground", label: "Playground" },
  { page: "/models", label: "Models" },
] as const;

export type ApiViewPage = (typeof TABS)[number]["page"];

export interface DevelopersLayoutProps {
  current: ApiViewPage;
  surfaces: DeveloperSurfaces;
  /** A title in place of "API". With no app the first page uses it to greet a visitor. */
  title?: string;
  actions?: ReactNode;
  children: ReactNode;
}

/** The frame of the API view: one page, with each part of it a tab. */
export function DevelopersLayout({ current, surfaces, title = "API", actions, children }: DevelopersLayoutProps) {
  const Link = useLink();
  const base = useApiViewBase();
  const app = useAppAvailable();
  // Where there is a Studio, keys are made in it.
  const at = (page: ApiViewPage) => (page === "" && app && base === "/developers" ? "/studio/api" : `${base}${page}`);
  const tabs = TABS.map((tab) => ({ href: at(tab.page), label: tab.label }));
  return (
    <Page title={title} description={describeService(surfaces)} actions={actions} width="wide" tabs={<TabNav label="API" tabs={tabs} current={at(current)} Link={Link} />}>
      {children}
    </Page>
  );
}
