"use client";

import type { PersonApiKey } from "@livepeer/api-client";
import { answered, Button, Sheet } from "@livepeer/ui";
import { useState, type ComponentType, type ReactNode } from "react";

import { moment } from "../components/format";
import { Panel, Status } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

type LinkType = ComponentType<{ href: string; className?: string; children: ReactNode }>;

/** A key someone made, with their name where sign-in gives one. */
export interface PersonKeyRow extends PersonApiKey {
  person: string | null;
}

export interface PeopleKeysProps {
  keys: PersonKeyRow[];
  revoke: (id: string) => Promise<PersonApiKey | null>;
  title: string;
  description?: string;
  empty: string;
  /** Given on a list of everyone's keys, to name each key's person and link to them. Left out on one person's page. */
  Link?: LinkType;
}

/** What a key's status is called. One an operator revoked says so, as its owner's own page does. */
const statusOf = (key: PersonApiKey): string => (key.status === "revoked" && key.revoked_by === "operator" ? "revoked_by_operator" : key.status);

/**
 * The API keys people made in the API view, for an operator: whose each is, its name and first
 * characters, when it was made and last used. The key itself is never here; the instance doesn't have it.
 */
export function PeopleKeys({ keys: initial, revoke, title, description, empty, Link }: PeopleKeysProps) {
  const can = useOperatorCan();
  const [keys, setKeys] = useState(initial);
  const [revoking, setRevoking] = useState<PersonKeyRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setRevoking(null);
    setError(null);
  };

  return (
    <Panel title={title} description={description}>
      <Table
        caption={title}
        rows={keys}
        rowKey={(key) => key.id}
        empty={empty}
        columns={[
          {
            key: "label", header: "Key", sort: (key) => key.label,
            cell: (key) => (
              <>
                <span className="font-medium">{key.label}</span>
                <span className="block whitespace-nowrap font-mono text-caption text-muted-foreground">{key.prefix}…</span>
                {/* A narrow screen has no room for the Person column, so the person goes under the key. */}
                {Link ? <span className="block truncate text-caption text-muted-foreground md:hidden">{key.person ?? key.user_id}</span> : null}
              </>
            ),
          },
          ...(Link ? [{ key: "person", header: "Person", sort: (key: PersonKeyRow) => key.person ?? key.user_id, wide: true, cell: (key: PersonKeyRow) => <Link href={`/console/customers/${encodeURIComponent(key.user_id)}`} className="whitespace-nowrap text-foreground underline underline-offset-2">{key.person ?? key.user_id}</Link> }] : []),
          { key: "status", header: "Status", sort: (key) => statusOf(key), cell: (key) => <span className="whitespace-nowrap"><Status value={statusOf(key)} /></span> },
          { key: "created", header: "Made", sort: (key) => moment(key.created_at), cell: (key) => <When at={key.created_at} />, mono: true, align: "right", wide: true },
          { key: "used", header: "Last used", sort: (key) => moment(key.last_used_at), cell: (key) => (key.last_used_at ? <When at={key.last_used_at} /> : "Never"), mono: true, align: "right", wide: true },
          ...(can("manage_keys") ? [{ key: "act", header: "", align: "right" as const, cell: (key: PersonKeyRow) => (key.status === "revoked" ? null : <Button size="sm" variant="ghost" onClick={() => setRevoking(key)}>Revoke</Button>) }] : []),
        ]}
      />

      <Sheet open={revoking !== null} onOpenChange={(open) => !open && close()} title={`Revoke “${revoking?.label ?? ""}”?`} description={`Anything using this key stops working straight away, and ${revoking?.person ?? "its owner"} sees that the service revoked it. This can't be undone.`}>
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={close}>Keep it</Button>
          <Button
            variant="destructive" className="flex-1" disabled={busy}
            onClick={async () => {
              if (!revoking) return;
              setBusy(true);
              const result = await answered(revoke(revoking.id)).catch(() => null);
              setBusy(false);
              if (!result) return setError("The key wasn't revoked. Try again.");
              setKeys((current) => current.map((key) => (key.id === result.id ? { ...key, ...result } : key)));
              close();
            }}
          >
            {busy ? "Revoking…" : "Revoke key"}
          </Button>
        </div>
      </Sheet>
    </Panel>
  );
}
