import type { ModelRecord } from "@livepeer/api-client";

import { count, span } from "../components/format";
import { OPERATOR, PERFORMANCE } from "../components/operator-columns";
import { Panel, Stat } from "../components/parts";
import { Table } from "../components/table";

/** How a model has done for this instance, and who ran it. For the people who run the instance. */
export function ModelRecordView({ record }: { record: ModelRecord }) {
  const { jobs, succeeded, median_run_ms: median, operators, looked_through: through } = record;
  return (
    <Panel title="On this instance" description={through === 0 ? "Fills in once this instance has run some jobs." : `From this instance’s latest ${through === 1 ? "job" : `${count(through)} jobs`}, whichever model they ran.`}>
      {jobs === 0 ? (
        <div className="rounded-card border border-dashed border-input px-6 py-10 text-center text-[13px] text-muted-foreground">{through === 0 ? "No jobs yet." : "None of them ran this model."}</div>
      ) : (
        <div className="flex flex-col gap-3">
          <div className="grid grid-cols-3 gap-3">
            <Stat label="Jobs" value={count(jobs)} />
            <Stat label="Worked" value={`${Math.floor((succeeded / jobs) * 100)}%`} hint={`${count(jobs - succeeded)} didn’t`} />
            <Stat label="Usual time" value={median === null ? "—" : span(median)} about="Half of the jobs that worked were done within this, once they started." />
          </div>
          <Table caption="Compute operators that ran it" rows={operators} rowKey={(operator) => operator.orchestrator_url} empty="No operator is on record for these jobs." columns={[OPERATOR, ...PERFORMANCE]} />
        </div>
      )}
    </Panel>
  );
}
