import type { ComputeOperator } from "@livepeer/api-client";

import { count, host } from "./format";
import type { Column } from "./table";

/** Who an operator is, and how it did. */
export const OPERATOR: Column<ComputeOperator> = { key: "host", header: "Operator", sort: (operator) => host(operator.orchestrator_url), cell: (operator) => <span className="font-mono text-[12px]">{host(operator.orchestrator_url)}</span> };
export const PERFORMANCE: ReadonlyArray<Column<ComputeOperator>> = [
  { key: "jobs", header: "Jobs", sort: (operator) => operator.jobs, cell: (operator) => count(operator.jobs), mono: true, align: "right" },
  { key: "fail", header: "Failed", sort: (operator) => operator.jobs ? operator.failures / operator.jobs : 0, cell: (operator) => `${operator.jobs ? ((operator.failures / operator.jobs) * 100).toFixed(1) : "0.0"}%`, mono: true, align: "right" },
  { key: "time", header: "Median response", sort: (operator) => operator.median_response_ms || null, cell: (operator) => (operator.median_response_ms ? `${(operator.median_response_ms / 1000).toFixed(1)} s` : "—"), mono: true, align: "right", wide: true },
];
