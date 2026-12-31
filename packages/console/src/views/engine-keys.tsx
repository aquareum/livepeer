"use client";

import type { AccessKey, IssuableKeyKind } from "@livepeer/api-client";
import { answered, Button, Chip, Field, Input, Sheet } from "@livepeer/ui";
import { Plus } from "lucide-react";
import { useState, type FormEvent } from "react";

import { moment } from "../components/format";
import { Panel, Status } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

export interface EngineKeysProps {
  keys: AccessKey[];
  issue: (input: { actor_id: string; label: string; kind: IssuableKeyKind }) => Promise<{ key: AccessKey; token: string | null } | { error: string }>;
  revoke: (keyId: string) => Promise<AccessKey | null>;
}

const KINDS: Array<{ value: IssuableKeyKind; label: string; hint: string }> = [
  { value: "actor", label: "Builder", hint: "One account: runs jobs and reads its own data." },
  { value: "auditor", label: "Reader", hint: "Read-only across this instance." },
];
const KIND_LABEL: Record<AccessKey["kind"], string> = { actor: "builder", auditor: "reader", tenant_admin: "admin", clearinghouse_admin: "clearinghouse admin", service: "service" };

/** How many keys are listed until the rest are asked for. There is one for every account. */
const SHOWN = 8;

/**
 * The keys the engine checks: the instance's own, and one it makes for each account. Nobody calls the instance
 * with these, so they are with the rest of its workings and not among the API keys people make. The instance's
 * own come first, since revoking one of those stops more than one person.
 */
export function EngineKeysPanel({ keys: initial, issue, revoke }: EngineKeysProps) {
  const can = useOperatorCan();
  const [keys, setKeys] = useState(initial);
  const [all, setAll] = useState(false);
  const [creating, setCreating] = useState(false);
  const [kind, setKind] = useState<IssuableKeyKind>("actor");
  const [actor, setActor] = useState("");
  const [label, setLabel] = useState("");
  const [token, setToken] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [revoking, setRevoking] = useState<AccessKey | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await answered(issue({ actor_id: actor.trim(), label: label.trim(), kind })).catch(() => ({ error: "The key wasn't issued." }));
    if ("error" in result) setError(result.error);
    else {
      setKeys((current) => [result.key, ...current]);
      setToken(result.token);
    }
    setBusy(false);
  };
  const close = () => {
    setCreating(false);
    setToken(null);
    setError(null);
    setActor("");
    setLabel("");
  };

  const sorted = [...keys].sort((a, b) => Number(a.kind === "actor") - Number(b.kind === "actor"));

  return (
    <div id="engine-keys" className="scroll-mt-6 md:scroll-mt-[calc(var(--page-bar)+24px)]">
      <Panel
        title="Engine keys"
        description="Made and used by the instance itself: one for each account, and its own. Nothing needs doing here unless one has leaked."
        actions={can("manage_keys") ? <Button size="sm" variant="outline" onClick={() => setCreating(true)}><Plus />Issue a key</Button> : null}
      >
        <Table
          caption="Engine keys"
          rows={sorted}
          first={all ? undefined : SHOWN}
          rowKey={(key) => key.key_id}
          empty="No keys have been issued."
          columns={[
            { key: "label", header: "Key", sort: (key) => key.label || key.key_id, cell: (key) => <span className="font-medium">{key.label || key.key_id}</span> },
            { key: "kind", header: "Kind", sort: (key) => KIND_LABEL[key.kind], cell: (key) => KIND_LABEL[key.kind], mono: true },
            { key: "actor", header: "Account", sort: (key) => key.actor_id, cell: (key) => key.actor_id, code: true, wide: true },
            { key: "status", header: "Status", sort: (key) => (key.revoked_at ? "revoked" : "active"), cell: (key) => <Status value={key.revoked_at ? "revoked" : "active"} /> },
            { key: "created", header: "Created", sort: (key) => moment(key.created_at), cell: (key) => <When at={key.created_at} />, mono: true, align: "right", wide: true },
            ...(can("manage_keys") ? [{ key: "act", header: "", align: "right" as const, cell: (key: AccessKey) => (key.revoked_at ? null : <Button size="sm" variant="ghost" onClick={() => setRevoking(key)}>Revoke</Button>) }] : []),
          ]}
        />
        {sorted.length > SHOWN ? <Button size="sm" variant="ghost" className="mt-2" onClick={() => setAll(!all)}>{all ? "Show fewer" : `Show all ${sorted.length}`}</Button> : null}
      </Panel>

      <Sheet open={creating} onOpenChange={(open) => !open && close()} title={token ? "Copy the key now" : "Issue an engine key"} description={token ? "It's shown once. Store it somewhere safe." : undefined}>
        {token ? (
          <div className="flex flex-col gap-3">
            <p className="break-all rounded-field bg-muted px-3 py-2.5 font-mono text-[12px]">{token}</p>
            <Button variant="primary" onClick={close}>Done</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-3">
            <div>
              <div className="flex gap-1.5" role="radiogroup" aria-label="Kind of key">
                {KINDS.map((option) => (
                  <Chip key={option.value} role="radio" aria-checked={kind === option.value} selected={kind === option.value} onClick={() => setKind(option.value)}>{option.label}</Chip>
                ))}
              </div>
              <p className="mt-1.5 text-caption text-muted-foreground">{KINDS.find((option) => option.value === kind)?.hint}</p>
            </div>
            <Field label="Account id"><Input value={actor} onChange={(event) => setActor(event.target.value)} placeholder="acme-studio" required className="font-mono" /></Field>
            <Field label="Label"><Input value={label} onChange={(event) => setLabel(event.target.value)} placeholder="Render agent" /></Field>
            {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
            <Button type="submit" variant="primary" disabled={busy || actor.trim() === ""}>{busy ? "Issuing…" : "Issue key"}</Button>
          </form>
        )}
      </Sheet>

      <Sheet open={revoking !== null} onOpenChange={(open) => !open && setRevoking(null)} title={`Revoke “${revoking?.label || revoking?.key_id || ""}”?`} description={revoking?.kind === "actor" ? "Jobs for this account stop working straight away, in Studio and with its API keys. This can't be undone." : "If the instance uses this key, it stops reading from the engine, or running it, for everyone, until it is given another. This can't be undone."}>
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setRevoking(null)}>Keep it</Button>
          <Button
            variant="destructive" className="flex-1"
            onClick={async () => {
              const result = revoking ? await answered(revoke(revoking.key_id)).catch(() => null) : null;
              if (result) setKeys((current) => current.map((key) => (key.key_id === result.key_id ? result : key)));
              setRevoking(null);
            }}
          >
            Revoke key
          </Button>
        </div>
      </Sheet>
    </div>
  );
}
