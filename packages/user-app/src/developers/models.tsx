"use client";

import { byModelGroup, makes, modelGroup } from "@livepeer/api-client/makes";
import type { Offering } from "@livepeer/api-client/types";
import { Badge, Card, EmptyState, Input, MakesIcon } from "@livepeer/ui";
import { Blocks, Search } from "lucide-react";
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

/** What can be run here. One the playground can run opens there. */
export function ModelsScreen({ entries }: { entries: ModelsEntry[] }) {
  const Link = useLink();
  const app = useAppAvailable();
  const base = useApiViewBase();
  const money = useMoney();
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? entries.filter((entry) => `${entry.offering.app} ${modelGroup(entry.offering.app)} ${entry.kind} ${entry.placement}`.toLowerCase().includes(needle)) : entries;
  }, [entries, query]);

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <p className="text-body text-muted-foreground">
          <span className="font-mono text-foreground">{entries.length}</span> models on the network right now, registered by compute operators.
        </p>
        <div className="relative w-full sm:w-[260px]">
          <Search className="pointer-events-none absolute left-3.5 top-1/2 size-4 -translate-y-1/2 text-subtle-foreground" aria-hidden />
          <Input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search models" aria-label="Search models" className="rounded-full pl-10" />
        </div>
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={Blocks} title={entries.length === 0 ? "Nothing discovered yet" : "Nothing matches"} body={entries.length === 0 ? "The engine hasn't reported any models. Check the engine connection in the console." : "Try part of a name, like “video” or “transcode”."} />
      ) : (
        <div className="space-y-6">
          {byModelGroup(shown, ({ offering }) => offering.app).map(({ group, items }) => (
            <section key={group}>
              <h2 className="mb-3 text-body font-semibold">{group}</h2>
              <Card className="divide-y divide-hairline">
                {items.map(({ offering, placement, kind, price, playable }) => {
                  const line = (
                    <>
                      <MakesIcon makes={makes(offering.app)} className="size-8 rounded-[9px] [&_svg]:size-4" />
                      <div className="min-w-0 flex-1">
                        <p className="flex flex-wrap items-center gap-2 text-body font-medium">
                          {offeringLabel(offering.app)}
                          {offering.modes.includes("persistent") && !playable ? <Badge>Session</Badge> : null}
                          {offering.stale ? <Badge tone="warn">Stale</Badge> : null}
                        </p>
                        <p className="mt-0.5 truncate font-mono text-[11px] text-subtle-foreground">{offering.app} · {kind}{app ? ` · ${placement}` : ""}</p>
                      </div>
                      <div className="flex basis-full flex-wrap justify-between gap-x-3 pl-12 font-mono text-[11px] text-muted-foreground sm:block sm:basis-auto sm:pl-0 sm:text-right">
                        <p>{priceWords(price, money)}</p>
                        <p className="text-subtle-foreground">{offering.ready_count}/{offering.runner_count} runners ready</p>
                      </div>
                    </>
                  );
                  const key = `${offering.app}:${offering.rate_low?.unit ?? ""}`;
                  const row = "flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3";
                  return playable ? <Link key={key} href={`${base}/playground?model=${offering.app}`} className={`${row} transition-colors hover:bg-hover`}>{line}</Link> : <div key={key} className={row}>{line}</div>;
                })}
              </Card>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
