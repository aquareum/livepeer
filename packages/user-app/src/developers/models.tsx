"use client";

import { byModel, makes, modelMatches, modelTabs, modelWords, sizeWords, type ModelEntry, type ModelGroup } from "@livepeer/api-client/makes";
import type { Offering } from "@livepeer/api-client/types";
import { Badge, Button, Card, cn, EmptyState, Input, MakesIcon, Segmented } from "@livepeer/ui";
import { Blocks, ChevronRight, Search } from "lucide-react";
import { useMemo, useState } from "react";

import { offeringLabel } from "../lib/offering";
import { useAppAvailable } from "../shell/app-available";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { useApiViewBase } from "./api-view";
import { priceWords, type RunPrice } from "./playground-model";

export interface ModelsEntry {
  offering: Offering;
  /** Where the instance presents it: "Chat, Create", or "Catalogue only". */
  placement: string;
  kind: string;
  /** What a run costs the person. */
  price: RunPrice | null;
  /** Whether the playground can run it. One that only opens a session isn't run with a single request. */
  playable: boolean;
}

/** How many models are drawn at first, and how many more each time. */
const PAGE = 25;

/** What can be run here, each model once. It opens its own page, or its sizes when it is sold in several. */
export function ModelsScreen({ entries }: { entries: ModelsEntry[] }) {
  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<ModelGroup | "All">("All");
  const [limit, setLimit] = useState(PAGE);
  const models = useMemo(() => byModel(entries, ({ offering }) => offering), [entries]);
  const found = useMemo(() => models.filter((model) => modelMatches(model, query, `${model.items[0].kind} ${model.items[0].placement}`)), [models, query]);
  const listed = group === "All" ? found : found.filter((model) => model.group === group);

  if (models.length === 0) return <EmptyState icon={Blocks} title="Nothing discovered yet" body="The engine hasn't reported any models. Check the engine connection in the console." />;
  return (
    <>
      <p className="mb-4 text-body text-muted-foreground">
        <span className="font-mono text-foreground">{models.length}</span> models on the network right now, registered by compute operators.
      </p>
      <div className="mb-4 flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
        <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] lg:mx-0 lg:px-0">
          <Segmented size="sm" label="Type" value={group} onValueChange={(value) => { setGroup(value); setLimit(PAGE); }} options={modelTabs(models, found)} />
        </div>
        <div className="relative w-full lg:w-[260px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
          <Input type="search" value={query} onChange={(event) => { setQuery(event.target.value); setLimit(PAGE); }} placeholder="Search models" aria-label="Search models" className="rounded-full pl-10" />
        </div>
      </div>
      {listed.length === 0 ? (
        <EmptyState icon={Blocks} title="Nothing matches" body={found.length > 0 ? "There are matches under another type. Choose All to see them." : "Try part of a name, like “video” or “transcode”."} />
      ) : (
        <>
          <Card className="divide-y divide-hairline">{listed.slice(0, limit).map((model) => <Model key={model.key} model={model} />)}</Card>
          <div className="mt-3 flex min-h-8 items-center justify-between gap-3 text-caption text-muted-foreground">
            <p role="status">Showing {Math.min(limit, listed.length)} of {listed.length} {listed.length === 1 ? "model" : "models"}</p>
            {listed.length > limit ? <Button variant="secondary" size="sm" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, listed.length - limit)} more</Button> : null}
          </div>
        </>
      )}
    </>
  );
}

const ROW = "flex w-full flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 text-left transition-colors hover:bg-hover";

/** From the cheapest size's price to the dearest's. */
function priceOf(items: ReadonlyArray<ModelsEntry>): RunPrice | null {
  const prices = items.flatMap(({ price }) => (price ? [price] : []));
  const [first] = prices;
  return first ? { ...first, credits: Math.min(...prices.map(({ credits }) => credits)), most: Math.max(...prices.map(({ credits, most }) => most ?? credits)) } : null;
}

function Model({ model: { model, items } }: { model: ModelEntry<ModelsEntry> }) {
  const Link = useLink();
  const app = useAppAvailable();
  const base = useApiViewBase();
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const [{ offering, kind, placement, playable }] = items;
  const many = items.length > 1;
  const line = (
    <>
      <MakesIcon makes={makes(model)} className="size-8 rounded-[9px] [&_svg]:size-4" />
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-center gap-2 text-body font-medium">
          {many ? modelWords(model) : offeringLabel(offering.app)}
          {many ? (
            <span className="inline-flex items-center gap-0.5 text-caption font-normal text-muted-foreground">
              {items.length} sizes
              <ChevronRight aria-hidden className={cn("size-3.5 transition-transform duration-200 ease-out-expo", open && "rotate-90")} />
            </span>
          ) : null}
          {offering.modes.includes("persistent") && !playable ? <Badge>Session</Badge> : null}
          {items.every((item) => item.offering.stale) ? <Badge tone="warn">Stale</Badge> : null}
        </p>
        <p className="mt-0.5 truncate font-mono text-[11px] text-subtle-foreground">{many ? model : offering.app} · {kind}{app ? ` · ${placement}` : ""}</p>
      </div>
      <div className="flex basis-full flex-wrap justify-between gap-x-3 pl-12 font-mono text-[11px] text-muted-foreground sm:block sm:basis-auto sm:pl-0 sm:text-right">
        <p>{priceWords(priceOf(items), money)}</p>
        <p className="text-subtle-foreground">{Math.max(...items.map((item) => item.offering.ready_count))}/{Math.max(...items.map((item) => item.offering.runner_count))} runners ready</p>
      </div>
    </>
  );
  if (!many) return <Link href={`${base}/models/${offering.app}`} className={ROW}>{line}</Link>;
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={ROW}>{line}</button>
      {open ? (
        <ul className="divide-y divide-hairline border-t border-hairline bg-hover/40">
          {items.map((item) => (
            <li key={item.offering.app}>
              <Link href={`${base}/models/${item.offering.app}`} className="flex items-center justify-between gap-3 py-2 pl-16 pr-4 text-caption text-muted-foreground transition-colors hover:bg-hover hover:text-foreground">
                <span>{sizeWords(item.offering.app) ?? "No size given"}</span>
                <span className="font-mono text-[11px]">{priceWords(item.price, money)}</span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
