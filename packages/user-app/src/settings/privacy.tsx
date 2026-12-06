"use client";

import { Card } from "@livepeer/ui";
import { ArrowUpRight, ChevronDown, Eye, EyeOff } from "lucide-react";
import { useState } from "react";

import type { PrivacyAccount, PrivacyRow, PrivacySight } from "./privacy-tiers";

const COLUMNS = "grid grid-cols-[minmax(0,1fr)_4rem_4rem_1rem] items-center gap-x-1 px-4 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_1.25rem] sm:gap-x-2";

function Sight({ sight, who }: { sight: PrivacySight; who: string }) {
  const party = `The ${who.toLowerCase().replace("gpu", "GPU")}`;
  if (sight === "hour") {
    return (
      <span aria-label={`${party} holds this for an hour`} className="text-center font-mono text-caption text-foreground">
        1 hour
      </span>
    );
  }
  const Icon = sight === "sees" ? Eye : EyeOff;
  return (
    <span className="flex justify-center">
      <Icon role="img" aria-label={sight === "sees" ? `${party} sees this` : `${party} doesn't see this`} className={sight === "sees" ? "size-[18px] text-foreground" : "size-[18px] text-muted-foreground"} strokeWidth={1.75} />
    </span>
  );
}

/** One line of the table. It opens in place to give the reasons behind its two answers. */
function Line({ row, instance, compute, open, onToggle }: { row: PrivacyRow; instance: string; compute: string; open: boolean; onToggle: () => void }) {
  return (
    <div>
      <button type="button" aria-expanded={open} onClick={onToggle} className={`${COLUMNS} min-h-[56px] w-full py-3 text-left transition-colors duration-200 hover:bg-hover`}>
        <span className="min-w-0">
          <span className="block text-body font-medium text-foreground">{row.label}</span>
          {row.hint ? <span className="mt-0.5 block text-caption text-muted-foreground">{row.hint}</span> : null}
        </span>
        <Sight sight={row.instance} who={instance} />
        <Sight sight={row.compute} who={compute} />
        <ChevronDown aria-hidden className={`size-4 text-subtle-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`} strokeWidth={1.75} />
      </button>
      <div className={`grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`} inert={!open}>
        <div className="overflow-hidden">
          <p className="max-w-[60ch] px-4 pb-4 pt-1 text-body text-muted-foreground">{row.detail}</p>
        </div>
      </div>
    </div>
  );
}

/**
 * Who can see a job, for the person signed in: one small table of what each party sees on this instance, each
 * row opening to its reasons. Other ways of running the software are no choice they can make here, so they
 * get one closing row that links out, and the rest is left to `get_privacy` and the docs. The words come from `privacyAccount`.
 */
export function PrivacySettings({ account, source }: { account: PrivacyAccount; /** Where the software's source and its guide to running it live. */ source: string }) {
  const { here } = account;
  const [open, setOpen] = useState<string | null>(null);
  return (
    <section>
      <h2 className="mb-1 text-body font-semibold text-foreground">Who sees what</h2>
      <p className="mb-3 max-w-[64ch] text-caption text-muted-foreground">{here.lead}</p>
      <Card className="divide-y divide-hairline overflow-hidden">
        <div className={`${COLUMNS} py-2.5 text-caption font-medium text-muted-foreground`}>
          <span />
          <span className="text-center sm:whitespace-nowrap">{here.instance}</span>
          <span className="text-center sm:whitespace-nowrap">{here.compute}</span>
          <span />
        </div>
        {here.rows.map((row) => (
          <Line key={row.label} row={row} instance={here.instance} compute={here.compute} open={open === row.label} onToggle={() => setOpen(open === row.label ? null : row.label)} />
        ))}
        <p className="px-4 py-3 text-caption text-muted-foreground">{here.caution}</p>
      </Card>
      <Card className="mt-3 overflow-hidden">
        <a href={source} target="_blank" rel="noreferrer" className="flex min-h-[56px] items-center justify-between gap-4 px-4 py-3 transition-colors duration-200 hover:bg-hover">
          <span className="min-w-0">
            <span className="block text-body font-medium text-foreground">Run it yourself</span>
            <span className="mt-0.5 block text-caption text-muted-foreground">This software is open source. On your own instance and your own GPUs, nobody else sees anything.</span>
          </span>
          <ArrowUpRight aria-hidden className="size-4 shrink-0 text-subtle-foreground" strokeWidth={1.75} />
        </a>
      </Card>
    </section>
  );
}
