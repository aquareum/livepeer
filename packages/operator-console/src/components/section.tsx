"use client";

import { TabNav, type TabLink } from "@livepeer/ui";
import { createContext, useContext, type ComponentType, type ReactNode } from "react";

import type { ConsoleLinkProps } from "../shell/console-shell";
import { currentTab } from "../shell/admin-nav";

const InSection = createContext(false);

export interface ConsoleSectionProps {
  title: string;
  description?: string;
  /** The section's pages. The one on screen is the longest whose address the page is at or under. */
  tabs: ReadonlyArray<TabLink>;
  pathname: string;
  Link: ComponentType<ConsoleLinkProps>;
  children: ReactNode;
}

/** One sidebar entry that holds several pages, each a tab: the API page. With one page there are no tabs. */
export function ConsoleSection({ title, description, tabs, pathname, Link, children }: ConsoleSectionProps) {
  return (
    <>
      <div className="mx-auto w-full max-w-[1280px] px-4 pt-5 md:px-6">
        <h1 className="text-[20px] font-semibold leading-7 tracking-[-0.01em]">{title}</h1>
        {description ? <p className="mt-0.5 max-w-[70ch] text-[13px] text-muted-foreground">{description}</p> : null}
        {tabs.length > 1 ? (
          <div className="mt-3">
            <TabNav label={title} tabs={tabs} current={currentTab(pathname, tabs)} Link={Link} />
          </div>
        ) : null}
      </div>
      <InSection.Provider value>{children}</InSection.Provider>
    </>
  );
}

/** A page's own title: the page's heading, or the heading of one part of a section, under the section's. */
export function PageTitle({ children }: { children: ReactNode }) {
  return useContext(InSection)
    ? <h2 className="text-[16px] font-semibold leading-6">{children}</h2>
    : <h1 className="text-[20px] font-semibold leading-7 tracking-[-0.01em]">{children}</h1>;
}

/** Holds something that isn't one of the admin's own views at the width of one that is. */
export function ConsoleBody({ children }: { children: ReactNode }) {
  return <div className="mx-auto w-full max-w-[1280px] px-4 pb-12 pt-5 md:px-6">{children}</div>;
}
