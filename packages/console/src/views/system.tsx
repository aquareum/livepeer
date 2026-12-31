import type { DataSource, EngineHealth, GenerationTally, InstanceUpdates, OperatorAuditEntry } from "@livepeer/api-client";

import { ago, count, size } from "../components/format";
import { ConsolePage, Panel, Queue, Status } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import { EngineKeysPanel, type EngineKeysProps } from "./engine-keys";
import { OperatorPhonesPanel, type OperatorPhonesProps } from "./operator-phones";
import { PhoneActivityPanel } from "./phone-activity";
import { UpdatePanel } from "./update-panel";

export interface SystemCheck {
  name: string;
  ok: boolean;
  detail: string;
  fix?: string;
}

export interface SystemViewProps {
  health: EngineHealth | null;
  healthError: string | null;
  /** The instance's own part of generation. Null when it couldn't be read. */
  tally: GenerationTally | null;
  provider: { name: string; id: string };
  /** Whether there is a newer version. Null when it couldn't be read. */
  updates: InstanceUpdates | null;
  versions: { app: string; enginePinned: string; engineRunning: string | null };
  checks: SystemCheck[];
  dataSources: Array<{ name: string; source: DataSource; area: string }>;
  sources: ReadonlyArray<{ name: string; source: DataSource }>;
  /** The phones enrolled for the console, and how to revoke them. */
  phones: OperatorPhonesProps;
  /** The engine's keys. Null when they couldn't be read. */
  engineKeys: EngineKeysProps | null;
  /** What those phones did and were refused, newest first. */
  phoneActivity: OperatorAuditEntry[];
  /** Whether the instance can send alerts to each kind of phone. Null while the console isn't offered on phones. */
  alerts: Array<{ to: string; detail: string }> | null;
}

export function SystemView({ health, healthError, tally, provider, updates, versions, checks, dataSources, sources, phones, phoneActivity, engineKeys, alerts }: SystemViewProps) {
  const passing = checks.filter((check) => check.ok).length;
  return (
    <ConsolePage title="System" ask={["Is there an update?", "Why did jobs fail this week?"]} description="Whether the instance, the engine and the payment provider are connected and healthy." sources={sources}>
      {updates ? <UpdatePanel updates={updates} /> : null}
      <div className="grid gap-6 @min-[776px]/page:grid-cols-2">
        <Panel title="Connections">
          <dl className="divide-y divide-hairline rounded-card border border-hairline bg-card text-[13px]">
            {[
              ["Engine", health ? <Status key="e" value={health.ready ? "ready" : "failed"} /> : <Status key="e" value="failed" />],
              ["Discovery", health ? health.discovery_error ?? `fresh, ${ago(health.discovery_observed_at)}` : healthError ?? "unknown"],
              ["Cost sync", health ? health.cost_sync_error ?? ago(health.cost_sync_at) : "unknown"],
              ["Jobs waiting", health ? <Queue key="q" health={health} /> : "unknown"],
              ["Engine role", health?.role ?? "unknown"],
              ["Payment provider", `${provider.name} (${provider.id})`],
              ...(alerts ?? []).map((entry) => [`Alerts to ${entry.to}`, entry.detail]),
            ].map(([term, value]) => (
              <div key={String(term)} className="flex min-h-9 items-center justify-between gap-4 px-4 py-1.5">
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="text-right font-mono text-[12px]">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="Versions">
          <dl className="divide-y divide-hairline rounded-card border border-hairline bg-card text-[13px]">
            {[
              ["App", versions.app],
              ["Engine, pinned", versions.enginePinned],
              ["Engine, running", versions.engineRunning ?? "not reachable"],
            ].map(([term, value]) => (
              <div key={term} className="flex min-h-9 items-center justify-between gap-4 px-4 py-1.5">
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="break-all text-right font-mono text-[12px]">{value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
      </div>

      <Panel title="Generation" description="What people have asked for and been given, in counts. What was asked for, and what was made, is theirs.">
        {tally ? (
          <dl className="divide-y divide-hairline rounded-card border border-hairline bg-card text-[13px]">
            {[
              ["Waiting to be collected", tally.collect_by ? <span key="c">{count(tally.to_collect)}, the first by <When at={tally.collect_by} /></span> : count(tally.to_collect)],
              ["Lost in the last 30 days", <span key="l" className={tally.lost > 0 ? "text-destructive" : undefined}>{count(tally.lost)}</span>],
              ["Kept in libraries", tally.stored_files === 0 ? "nothing yet" : `${size(tally.stored_bytes)} in ${count(tally.stored_files)} ${tally.stored_files === 1 ? "file" : "files"}`],
            ].map(([term, value]) => (
              <div key={String(term)} className="flex min-h-9 items-center justify-between gap-4 px-4 py-1.5">
                <dt className="text-muted-foreground">{term}</dt>
                <dd className="text-right font-mono text-[12px]">{value}</dd>
              </div>
            ))}
          </dl>
        ) : (
          <div className="rounded-card border border-dashed border-input px-6 py-8 text-center text-[13px] text-muted-foreground">These counts couldn’t be read from the instance’s database. Reload to try again.</div>
        )}
      </Panel>

      <Panel title="Doctor" description={`${passing} of ${checks.length} checks pass. The same checks as \`livepeer doctor\`.`}>
        <ul className="divide-y divide-hairline rounded-card border border-hairline bg-card">
          {checks.map((check) => (
            <li key={check.name} className="px-4 py-2.5">
              <div className="flex items-center justify-between gap-4 text-[13px]">
                <span className="font-medium">{check.name}</span>
                <span className="flex items-center gap-2">
                  <span className="font-mono text-[12px] text-muted-foreground">{check.detail}</span>
                  <Status value={check.ok ? "ok" : "failed"} />
                </span>
              </div>
              {!check.ok && check.fix ? <p className="mt-1 text-[12px] text-muted-foreground">Fix: {check.fix}</p> : null}
            </li>
          ))}
        </ul>
      </Panel>


      <OperatorPhonesPanel {...phones} />
      <PhoneActivityPanel entries={phoneActivity} />

      {engineKeys ? <EngineKeysPanel {...engineKeys} /> : null}

      <Panel title="Sources and gaps" description="Every function the console calls, and whether it reads the live engine or a mock. Detail and blockers are in docs/data-sources.md.">
        <Table
          caption="Data sources"
          rows={dataSources}
          rowKey={(row) => `${row.area}:${row.name}`}
          empty="No functions registered."
          columns={[
            { key: "name", header: "Function", sort: (row) => row.name, cell: (row) => row.name, code: true },
            { key: "area", header: "Area", sort: (row) => row.area, cell: (row) => row.area },
            { key: "source", header: "Source", sort: (row) => row.source, cell: (row) => row.source, mono: true, align: "right" },
          ]}
        />
      </Panel>
    </ConsolePage>
  );
}
