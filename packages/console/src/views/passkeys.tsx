"use client";

import { Button, Sheet } from "@livepeer/ui";
import { useState } from "react";

import { Panel } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";

export interface PasskeyRow {
  id: string;
  name: string;
  created_at: string;
  last_used_at: string | null;
}

export interface PasskeysProps {
  /** The signed-in operator's own, and nobody else's. */
  passkeys: PasskeyRow[];
  /** Answers with those left. */
  remove: (id: string) => Promise<PasskeyRow[]>;
}

/** The passkeys the signed-in operator confirms a change with, each removable when its device is lost. */
export function PasskeysPanel({ passkeys: initial, remove }: PasskeysProps) {
  const [rows, setRows] = useState(initial);
  const [asking, setAsking] = useState<PasskeyRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    if (!asking) return;
    setBusy(true);
    setError(null);
    try {
      setRows(await remove(asking.id));
    } catch {
      setError("That didn’t go through. Nothing was removed.");
    }
    setBusy(false);
    setAsking(null);
  };

  return (
    <Panel title="Confirming it’s you" description="What you confirm a sensitive change with, on the page you’re on. They’re yours alone and don’t sign you in. Remove one when its device is lost.">
      {error ? <p role="alert" className="mb-2 text-caption text-destructive">{error}</p> : null}
      <Table
        caption="Your passkeys"
        rows={rows}
        rowKey={(row) => row.id}
        empty="Nothing is set up. You’re offered Face ID, Touch ID or a passkey after you next confirm a change at the sign-in page."
        columns={[
          { key: "name", header: "Set up in", cell: (row) => <span className="font-medium">{row.name}</span> },
          { key: "added", header: "Added", cell: (row) => <When at={row.created_at} />, mono: true, wide: true },
          { key: "used", header: "Last used", cell: (row) => (row.last_used_at ? <When at={row.last_used_at} /> : "never"), mono: true },
          { key: "act", header: "", align: "right", cell: (row) => <Button size="sm" variant="ghost" onClick={() => setAsking(row)}>Remove</Button> },
        ]}
      />
      <Sheet open={asking !== null} onOpenChange={(open) => !open && setAsking(null)} title={`Remove “${asking?.name ?? ""}”?`} description="It stops confirming changes here at once. You’ll confirm at the sign-in page until you set one up again.">
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setAsking(null)}>Keep it</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void confirm()}>Remove</Button>
        </div>
      </Sheet>
    </Panel>
  );
}
