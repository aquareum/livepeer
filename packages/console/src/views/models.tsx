"use client";

import type { CapabilitySetting, DataSource, Offering } from "@livepeer/api-client";
import { byModel, modelMatches, modelOf, modelTabs, type ModelGroup } from "@livepeer/api-client/makes";
import { answered, Badge, Button, Input, Segmented, Sheet, sortRows, type Sorting } from "@livepeer/ui";
import { Search } from "lucide-react";
import { useMemo, useState, type ComponentType, type ReactNode } from "react";

import { MODEL_SORTS, ModelRows } from "../components/model-rows";
import { ConsolePage } from "../components/parts";
import { useOperatorCan } from "../shell/role";

export interface CapabilityRow {
  offering: Offering;
  /** Allowed by the instance's allow and block rules. */
  allowed: boolean;
  setting: CapabilitySetting;
}

export interface ModelsViewProps {
  rows: CapabilityRow[];
  /** The markup one has unless it has its own. Null where nothing is sold, so there is no price but the network's. */
  defaultMarkup: number | null;
  /** The markup every model has, where it is kept back when credits are bought and none can have its own. */
  oneMarkup: number | null;
  Link: ComponentType<{ href: string; className?: string; children: ReactNode }>;
  update: (app: string, patch: Partial<Omit<CapabilitySetting, "app">>) => Promise<CapabilitySetting>;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
  /** Whether anything has been set here over the config the instance was deployed with. */
  overridden: boolean;
  /** What was set here no longer makes a valid config, so the instance is running without it. */
  ignored: boolean;
  /** Forgets everything set here, and answers with the capabilities as the instance was deployed with them. */
  reset: () => Promise<CapabilityRow[]>;
}

/** How many models are drawn at first, and how many more each time. */
const PAGE = 25;

type Show = "all" | "offered" | "off";
const SHOW: ReadonlyArray<{ value: Show; label: string }> = [{ value: "all", label: "All" }, { value: "offered", label: "Offered" }, { value: "off", label: "Off" }];

const isOffered = ({ allowed, setting }: CapabilityRow): boolean => allowed && setting.enabled;

export function ModelsView({ rows: initial, defaultMarkup, oneMarkup, Link, update, sources, overridden, ignored, reset }: ModelsViewProps) {
  const can = useOperatorCan();
  // Offering a capability is a member's to switch; what it costs is an owner's.
  const prices = can("set_pricing");
  const [rows, setRows] = useState(initial);
  const [failed, setFailed] = useState<string | null>(null);
  // Whether there is anything set here to forget, and whether what was set is being left out.
  const [kept, setKept] = useState({ saved: overridden, ignored });
  const [resetting, setResetting] = useState(false);
  // Markup fields hold what was typed; a reset has to draw them again from what came back.
  const [drawn, setDrawn] = useState(0);

  const [query, setQuery] = useState("");
  const [group, setGroup] = useState<ModelGroup | "All">("All");
  const [show, setShow] = useState<Show>("all");
  const [limit, setLimit] = useState(PAGE);

  const models = useMemo(() => byModel(rows, ({ offering }) => offering), [rows]);
  const found = useMemo(() => models.filter((entry) => modelMatches(entry, query) && (show === "all" || entry.items.some(isOffered) === (show === "offered"))), [models, query, show]);
  const [sorting, setSorting] = useState<Sorting | null>(null);
  const listed = useMemo(() => {
    const kind = group === "All" ? found : found.filter((entry) => entry.group === group);
    const by = sorting && MODEL_SORTS[sorting.key];
    return by ? sortRows(kind, by, sorting.descending) : kind;
  }, [found, group, sorting]);
  /** A different list starts from its top. */
  const from = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setLimit(PAGE);
  };

  const forget = async () => {
    setResetting(false);
    setFailed(null);
    try {
      setRows(await answered(reset()));
      setKept({ saved: false, ignored: false });
      setDrawn((count) => count + 1);
    } catch {
      setFailed("everything");
    }
  };

  /** Saves for a model, and so for every size of it. */
  const save = async (app: string, patch: Partial<Omit<CapabilitySetting, "app">>) => {
    const previous = rows;
    const change = (settings: Partial<CapabilitySetting>) => setRows((current) => current.map((row) => (modelOf(row.offering.app) === app ? { ...row, setting: { ...row.setting, ...settings } } : row)));
    change(patch);
    setFailed(null);
    try {
      const saved = await answered(update(app, patch));
      // Only what was changed is the same for every size: one may still have a setting of its own beside it.
      change({ ...("enabled" in patch ? { enabled: saved.enabled } : {}), ...("markup" in patch ? { markup: saved.markup } : {}) });
      setKept({ saved: true, ignored: false });
    } catch {
      setRows(previous);
      setFailed(app);
    }
  };

  return (
    <ConsolePage title="Models" ask={["Which models fail the most?", "Which models cost the most this month?"]} description={`Everything the network offers right now. Choose what this instance offers${defaultMarkup === null ? "" : " and what it charges"}.${oneMarkup === null ? "" : ` Customers pay ${oneMarkup.toFixed(2)}× the network\u2019s price, for every model.`}`} sources={sources} actions={kept.saved && prices ? <Button variant="ghost" onClick={() => setResetting(true)}>Reset to deployed config</Button> : null} note="Discovery is live. What you set here is kept by this instance over the config it was deployed with, and is what people are served from; a change applies everywhere within 10 seconds. Allow and block rules come from the deployed config. Routing preferences need the engine to accept a routing constraint.">
      {failed ? <p role="alert" className="mb-3 text-[13px] text-destructive">The change to {failed} didn't save.</p> : null}
      {kept.ignored ? (
        <div role="status" className="mb-3 flex items-start gap-3 rounded-card border border-hairline bg-card px-4 py-3 text-[13px]">
          <Badge tone="warn" className="shrink-0 whitespace-nowrap">Not applied</Badge>
          <p className="text-muted-foreground">What was set here no longer makes a valid config in this version, so these are as the instance was deployed with them. Change one to replace it, or reset.</p>
        </div>
      ) : null}
      {rows.length === 0 ? (
        <div className="rounded-card border border-dashed border-input px-6 py-12 text-center text-[13px] text-muted-foreground">
          Discovery returned nothing. Check the engine's discovery status on the System page.
        </div>
      ) : (
        <>
          <div className="mb-3 flex flex-col gap-3 @min-[776px]/page:flex-row @min-[776px]/page:items-center @min-[776px]/page:justify-between">
            <div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] @min-[776px]/page:mx-0 @min-[776px]/page:px-0">
              <Segmented size="sm" label="Type" value={group} onValueChange={from(setGroup)} options={modelTabs(models, found)} />
            </div>
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1 @min-[776px]/page:w-[220px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 size-3.5 -translate-y-1/2 text-subtle-foreground" aria-hidden />
                <Input type="search" aria-label="Search models" placeholder="Search models" value={query} onChange={(event) => from(setQuery)(event.target.value)} className="h-9 rounded-full pl-8 text-[13px]" />
              </div>
              <Segmented size="sm" label="Show" value={show} onValueChange={from(setShow)} options={SHOW} />
            </div>
          </div>
          {listed.length === 0 ? (
            <div className="rounded-card border border-dashed border-input px-6 py-12 text-center text-[13px] text-muted-foreground">
              <p>No models match.</p>
              <Button variant="secondary" size="sm" className="mt-3" onClick={() => { from(setQuery)(""); setGroup("All"); setShow("all"); }}>Show all models</Button>
            </div>
          ) : (
            <>
              <ModelRows key={drawn} networkOnly={oneMarkup === null && defaultMarkup === null} models={listed.slice(0, limit)} sorting={sorting} onSort={from(setSorting)} defaultMarkup={defaultMarkup} Link={Link} save={(app, patch) => void save(app, patch)} mayPrice={prices} maySwitch={can("switch_capability")} />
              <div className="mt-3 flex min-h-8 items-center justify-between gap-3 text-[12px] text-muted-foreground">
                <p role="status">Showing {Math.min(limit, listed.length)} of {listed.length} {listed.length === 1 ? "model" : "models"}</p>
                {listed.length > limit ? <Button variant="secondary" size="sm" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, listed.length - limit)} more</Button> : null}
              </div>
            </>
          )}
        </>
      )}
      <Sheet open={resetting} onOpenChange={setResetting} title="Reset models to the deployed config?" description="Each one goes back to how the instance was deployed with it, within 10 seconds: what you switched off is offered again, and your markups are forgotten. That changes what people can use and what they are charged.">
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setResetting(false)}>Keep what's set</Button>
          <Button variant="destructive" className="flex-1" onClick={() => void forget()}>Reset</Button>
        </div>
      </Sheet>
    </ConsolePage>
  );
}
