"use client";

import { BoxCreature, cn, FrameDots, Page, useHouseBrand } from "@livepeer/ui";
import type { ReactNode } from "react";

import { DevelopersLayout, type ApiViewPage } from "../developers/developers-layout";
import { Composer } from "../home/composer";
import { COMPOSER_DEFAULTS, emptyComposer } from "../home/composer-defaults";
import { OpeningBackdrop } from "../home/home-backdrop";
import { HomeWords } from "../home/home-words";
import { BOX, FRAME, Frame, SET } from "../studio/frame";
import { StudioHeader } from "../studio/studio-header";
import { CHARACTERS_HEAD, LIBRARY_HEAD } from "./page-heads";

/**
 * Each page's outline, for the moment between opening it and having read what is on it. What is the same for everyone
 * is really there, and what has to be read has its place kept, so nothing moves when it comes.
 */

const nothing = () => undefined;

/** The place of something still to be read. */
const Place = ({ className }: { className: string }) => <span aria-hidden className={cn("block animate-pulse bg-foreground/[0.06]", className)} />;

/** Nothing in an outline can be pressed yet. */
function Outline({ of, children }: { of: string; children: ReactNode }) {
  return (
    <div role="status" aria-label={`${of} is loading`} className="flex min-h-0 flex-1 flex-col">
      <div inert className="flex min-h-0 flex-1 flex-col">{children}</div>
    </div>
  );
}

export function HomeLoading() {
  const house = useHouseBrand();
  return (
    <Outline of="Chat">
      <div className="relative flex flex-1 flex-col overflow-y-auto">
        <OpeningBackdrop />
        <HomeWords>
          <div className="relative mt-12 w-full md:mt-10">
            {house ? <BoxCreature letters={0} /> : null}
            <Composer value={emptyComposer(COMPOSER_DEFAULTS)} onChange={nothing} onSubmit={nothing} offerings={[]} agentModels={[]} guest={{ signIn: nothing, characters: true }} />
          </div>
          <div className="relative -mx-4 mt-3.5 flex w-[calc(100%+2rem)] justify-center-safe gap-2 overflow-hidden px-4 py-1">
            {[132, 156, 168, 132].map((width, at) => <span key={at} style={{ width }} className="shrink-0"><Place className="h-[38px] rounded-full" /></span>)}
            <span aria-hidden data-floor-edge className="absolute top-full h-24 [@media(max-height:620px)]:h-[70px]" />
          </div>
        </HomeWords>
      </div>
    </Outline>
  );
}

export function CreateLoading() {
  return (
    <Outline of="Create">
      <StudioHeader current="video" onChange={nothing} />
      <div className="mx-auto w-full max-w-[768px] px-4 pb-10 pt-1 md:px-6">
        <div className={SET}><Frame className={FRAME["16:9"]}><FrameDots /></Frame></div>
        <div className={cn(BOX, "mt-3")}>
          <div className="h-[60px]" />
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <div className="flex flex-1 gap-1.5 max-md:basis-full">{[120, 76, 60].map((width) => <span key={width} style={{ width }}><Place className="h-10 rounded-tool md:h-9" /></span>)}</div>
            <Place className="h-11 w-[124px] rounded-control max-md:w-full md:h-9" />
          </div>
        </div>
        <div className="mt-3.5 flex gap-2 overflow-hidden md:justify-center">{[96, 128, 84].map((width) => <span key={width} style={{ width }} className="shrink-0"><Place className="h-[38px] rounded-full" /></span>)}</div>
      </div>
    </Outline>
  );
}

export function CharactersLoading() {
  return (
    <Outline of={CHARACTERS_HEAD.title}>
      <Page {...CHARACTERS_HEAD} actions={<Place className="h-10 w-[148px] rounded-control md:h-8 md:w-[126px]" />}>
        {[2, 6].map((cards) => (
          <section key={cards} className="mb-10">
            <Place className="mb-3 h-5 w-28 rounded-[4px]" />
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 2xl:grid-cols-3">
              {Array.from({ length: cards }, (_, at) => (
                <li key={at} className="flex gap-3.5 rounded-card border border-hairline bg-card p-2">
                  <Place className="size-[72px] shrink-0 rounded-tool" />
                  <span className="flex-1 space-y-2 py-1.5"><Place className="h-3.5 w-28 rounded-[4px]" /><Place className="h-3 w-4/5 rounded-[4px]" /></span>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </Page>
    </Outline>
  );
}

export function ApiPageLoading({ current }: { current: ApiViewPage }) {
  return (
    <Outline of="API">
      <DevelopersLayout current={current} surfaces={{ api: true, mcp: true }}>
        <Place className="h-5 w-64 max-w-full rounded-[4px]" />
        {current === "/playground" ? (
          <div className="mt-4 grid gap-4 lg:grid-cols-2">{[0, 1].map((half) => <Place key={half} className="h-[420px] rounded-card" />)}</div>
        ) : (
          <div className="mt-4 divide-y divide-hairline rounded-card border border-hairline bg-card">
            {[0, 1, 2, 3].map((row) => <div key={row} className="flex items-center gap-4 px-4 py-4"><Place className="size-8 rounded-[9px]" /><Place className="h-3.5 w-1/3 rounded-[4px]" /></div>)}
          </div>
        )}
      </DevelopersLayout>
    </Outline>
  );
}

export function LibraryLoading() {
  return (
    <Outline of={LIBRARY_HEAD.title}>
      <Page {...LIBRARY_HEAD}>
        <div className="mb-5 flex flex-wrap items-center gap-2">
          <div className="min-w-[240px] flex-1 sm:max-w-[420px]"><Place className="h-10 rounded-field" /></div>
          <Place className="h-8 w-[232px] rounded-full" />
        </div>
        <ul className="columns-2 gap-3 md:columns-3 xl:columns-4 2xl:columns-5 [&>li]:mb-3">
          {["aspect-video", "aspect-[9/16]", "aspect-square", "aspect-video", "aspect-video", "aspect-square", "aspect-[9/16]", "aspect-video"].map((shape, at) => (
            <li key={at} className="break-inside-avoid"><Place className={cn("w-full rounded-media", shape)} /></li>
          ))}
        </ul>
      </Page>
    </Outline>
  );
}
