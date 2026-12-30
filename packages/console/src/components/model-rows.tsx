"use client";

import type { CapabilitySetting } from "@livepeer/api-client";
import { modelWords, sizeWords, type ModelEntry } from "@livepeer/api-client/makes";
import { Badge, cn, Input, pressed, SortHeading, Switch, type Sorting, type SortValue } from "@livepeer/ui";
import { ChevronRight } from "lucide-react";
import { Fragment, useState, type ComponentType, type ReactNode } from "react";

import type { CapabilityRow } from "../views/models";
import { networkAmount, networkPrice } from "./format";
import { ModelName } from "./parts";

const FIGURE = "px-3 text-right tabular-nums text-muted-foreground";

interface RowsProps {
  defaultMarkup: number | null;
  /** Whether nothing is sold here, so that the network's price is simply the price. */
  networkOnly: boolean;
  Link: ComponentType<{ href: string; className?: string; children: ReactNode }>;
  save: (model: string, patch: Partial<Omit<CapabilitySetting, "app">>) => void;
  mayPrice: boolean;
  maySwitch: boolean;
}

/** What pressing a column's name orders the models by. Markup and Offered are changed in their rows, which would then jump away. */
export const MODEL_SORTS: Readonly<Record<string, (entry: ModelEntry<CapabilityRow>) => SortValue>> = {
  model: ({ model }) => modelWords(model),
  runners: ({ items }) => fullest(items).offering.runner_count,
  price: ({ items: [cheapest] }) => networkAmount(cheapest.offering),
};

/** One row for each model, with one markup and one switch for every size it is sold in. The sizes open under it. */
export function ModelRows({ models, sorting, onSort, defaultMarkup, networkOnly, ...props }: RowsProps & { models: ReadonlyArray<ModelEntry<CapabilityRow>>; sorting: Sorting | null; onSort: (sorting: Sorting) => void }) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (key: string) => setOpen((current) => new Set(current.has(key) ? [...current].filter((entry) => entry !== key) : [...current, key]));
  const heading = (name: string) => ({ name, sorting, onSort: () => onSort(pressed(sorting, name, models.map((entry) => MODEL_SORTS[name]?.(entry)))) });
  return (
    <div className="overflow-x-auto rounded-card border border-hairline bg-card">
      <table className="w-full border-collapse text-[13px] leading-[18px]">
        <caption className="sr-only">Models</caption>
        <thead>
          <tr className="border-b border-hairline text-left text-[12px] text-subtle-foreground">
            <SortHeading {...heading("model")} className="h-9 pl-4 pr-1 font-medium sm:pr-3">Model</SortHeading>
            <SortHeading {...heading("runners")} align="right" className="hidden h-9 px-3 text-right font-medium md:table-cell">Runners</SortHeading>
            <SortHeading {...heading("price")} align="right" className="hidden h-9 px-3 text-right font-medium sm:table-cell">{networkOnly ? "Price" : "Network price"}</SortHeading>
            {defaultMarkup === null ? null : <th scope="col" className="h-9 px-1 text-right font-medium sm:px-3">Markup</th>}
            <th scope="col" className="h-9 pl-1 pr-4 text-right font-medium sm:pl-3">Offered</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {models.map((entry) => (
            <Fragment key={entry.key}>
              <ModelRow entry={entry} open={open.has(entry.key)} onToggle={() => toggle(entry.key)} defaultMarkup={defaultMarkup} networkOnly={networkOnly} {...props} />
              {open.has(entry.key) ? entry.items.map((item) => <SizeRow key={item.offering.app} item={item} markup={defaultMarkup !== null} Link={props.Link} />) : null}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function ModelRow({ entry: { model, items }, open, onToggle, defaultMarkup, networkOnly, Link, save, mayPrice, maySwitch }: RowsProps & { entry: ModelEntry<CapabilityRow>; open: boolean; onToggle: () => void }) {
  const [first] = items;
  const many = items.length > 1;
  const allowed = items.some((item) => item.allowed);
  const offered = items.filter((item) => item.allowed && item.setting.enabled).length;
  // Null when there is none, and undefined when its sizes were given different ones.
  const markup = items.every((item) => item.setting.markup === first.setting.markup) ? first.setting.markup : undefined;
  const cheapest = networkPrice(first.offering);
  const dearest = networkPrice(items[items.length - 1]!.offering);
  const price = cheapest === dearest ? cheapest : `${cheapest}–${dearest}`;
  const size = many ? null : sizeWords(first.offering.app);
  return (
    <tr className="transition-colors duration-150 hover:bg-hover">
      <td className="py-2 pl-4 pr-1 sm:pr-3">
        <ModelName app={model}>
          <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-medium">
            {many ? (
              <button type="button" aria-expanded={open} onClick={onToggle} className="group flex flex-wrap items-center gap-x-2 text-left">
                <span className="underline-offset-2 group-hover:underline">{modelWords(model)}</span>
                <span className="inline-flex items-center gap-0.5 text-[12px] font-normal text-muted-foreground">
                  {items.length} sizes
                  <ChevronRight aria-hidden className={cn("size-3.5 transition-transform duration-200 ease-out-expo", open && "rotate-90")} />
                </span>
              </button>
            ) : (
              <Link href={`/console/models/${first.offering.app}`} className="underline-offset-2 hover:underline">{modelWords(model)}</Link>
            )}
            {size ? <span className="text-[12px] font-normal text-muted-foreground">{size}</span> : null}
            {allowed ? null : <Badge tone="warn">Blocked by config</Badge>}
            {offered > 0 && offered < items.length ? <Badge>{offered} of {items.length} offered</Badge> : null}
          </span>
          {/* A phone has no room for the price's own column. */}
          <span className="mt-0.5 block text-[12px] tabular-nums text-muted-foreground sm:hidden"><span className="sr-only">{networkOnly ? "Price" : "Network price"} </span>{price}</span>
        </ModelName>
      </td>
      <td className={cn("hidden md:table-cell", FIGURE)}>{runners(items)}</td>
      <td className={cn("hidden whitespace-nowrap sm:table-cell", FIGURE)}>{price}</td>
      {defaultMarkup === null ? null : (
        <td className="px-1 text-right sm:px-3">
          <Input
            type="number"
            min="1"
            step="0.05"
            aria-label={`Markup for ${model}`}
            placeholder={markup === undefined ? "Mixed" : defaultMarkup.toFixed(2)}
            defaultValue={markup ?? ""}
            disabled={!mayPrice}
            onBlur={(event) => {
              const value = event.target.value ? Math.max(1, Number(event.target.value)) : null;
              if (value !== (markup ?? null)) save(model, { markup: value });
            }}
            className="ml-auto h-8 w-[60px] rounded-full px-3 text-right [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none text-[13px] tabular-nums sm:w-[76px]"
          />
        </td>
      )}
      <td className="pl-1 pr-4 text-right sm:pl-3">
        <Switch checked={offered > 0} disabled={!allowed || !maySwitch} onCheckedChange={(enabled) => save(model, { enabled })} aria-label={`Offer ${model}`} />
      </td>
    </tr>
  );
}

/** The same operators sell every size, so a model's runners are its fullest size's and not the sum. */
const fullest = (items: ReadonlyArray<CapabilityRow>): CapabilityRow => items.reduce((best, item) => (item.offering.runner_count > best.offering.runner_count ? item : best));

function runners(items: ReadonlyArray<CapabilityRow>): string {
  const most = fullest(items);
  return `${most.offering.ready_count}/${most.offering.runner_count}`;
}

/** One size of a model: what it costs, and what it has of its own. */
function SizeRow({ item: { offering, allowed, setting }, markup, Link }: { item: CapabilityRow; markup: boolean; Link: RowsProps["Link"] }) {
  return (
    <tr className="bg-hover/40">
      <td className="py-1.5 pl-[50px] pr-1 sm:pr-3">
        <Link href={`/console/models/${offering.app}`} className="text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{sizeWords(offering.app) ?? "No size given"}</Link>
        <span className="ml-2 text-[12px] tabular-nums text-subtle-foreground sm:hidden">{networkPrice(offering)}</span>
      </td>
      <td className={cn("hidden md:table-cell", FIGURE)}>{offering.ready_count}/{offering.runner_count}</td>
      <td className={cn("hidden sm:table-cell", FIGURE)}>{networkPrice(offering)}</td>
      {markup ? <td className="px-1 pr-4 text-right tabular-nums text-muted-foreground sm:px-3 sm:pr-6">{setting.markup?.toFixed(2)}</td> : null}
      <td className="pl-1 pr-4 text-right text-[12px] text-muted-foreground sm:pl-3">{!allowed ? "Blocked" : setting.enabled ? null : "Off"}</td>
    </tr>
  );
}
