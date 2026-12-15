import type { ComponentType, ReactNode } from "react";

import { count, usd } from "./format";
import { Panel } from "./parts";
import { Table } from "./table";

/** What one account has spent since it was made. */
export interface Spender {
  id: string;
  name: string;
  /** Where the account is looked after. Null for one the engine knows and nobody signs in to. */
  href: string | null;
  spent: number;
  /** What it may still spend. Null for one with no limit of its own. */
  left: number | null;
}

/** How many accounts are listed, the biggest spenders first. The rest are on the page `all` links to. */
const SHOWN = 10;

export function SpentBy({ title, header, spenders, empty, all, Link }: { title: string; header: string; spenders: ReadonlyArray<Spender>; empty: string; all: { href: string; label: string }; Link: ComponentType<{ href: string; className?: string; children: ReactNode }> }) {
  return (
    <Panel
      title={title}
      description={`Since each account was made.${spenders.length > SHOWN ? ` The ${SHOWN} who spent the most, of ${count(spenders.length)}.` : ""}`}
      actions={<Link href={all.href} className="text-[12px] text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">{all.label}</Link>}
    >
      <Table
        caption={`Costs ${title.toLowerCase()}`}
        rows={[...spenders].sort((a, b) => b.spent - a.spent).slice(0, SHOWN)}
        rowKey={(row) => row.id}
        empty={empty}
        columns={[
          { key: "name", header, cell: (row) => (row.href ? <Link href={row.href} className="text-foreground underline-offset-2 hover:underline">{row.name}</Link> : row.name) },
          { key: "spent", header: "Spent", cell: (row) => usd(row.spent), mono: true, align: "right" },
          { key: "left", header: "Left", cell: (row) => (row.left === null ? "no limit" : usd(row.left)), mono: true, align: "right" },
        ]}
      />
    </Panel>
  );
}
