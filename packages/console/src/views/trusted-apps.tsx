"use client";

import type { TrustedApp } from "@livepeer/api-client";
import { Button, Field, Input, Sheet } from "@livepeer/ui";
import { useState, type FormEvent } from "react";

import { Panel } from "../components/parts";
import { Table } from "../components/table";
import { When } from "../components/when";
import { useOperatorCan } from "../shell/role";

type Changed = { ok: true; apps: TrustedApp[] } | { ok: false; error: string };

export interface TrustedAppsProps {
  apps: TrustedApp[];
  add: (input: { name: string; redirectUri: string }) => Promise<Changed>;
  remove: (id: string) => Promise<Changed>;
}

/** The apps of someone else's that may sign people in without a spending limit, and read who they are. */
export function TrustedApps({ apps: initial, add, remove }: TrustedAppsProps) {
  const can = useOperatorCan();
  const [apps, setApps] = useState(initial);
  const [draft, setDraft] = useState<{ name: string; redirectUri: string } | null>(null);
  const [removing, setRemoving] = useState<TrustedApp | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setDraft(null);
    setRemoving(null);
    setError(null);
  };
  const run = async (change: () => Promise<Changed>) => {
    setBusy(true);
    setError(null);
    const result = await change().catch((): Changed => ({ ok: false, error: "That didn’t go through. Try again." }));
    setBusy(false);
    if (!result.ok) return setError(result.error);
    setApps(result.apps);
    close();
  };
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (draft) void run(() => add(draft));
  };
  const ready = draft !== null && draft.name.trim() !== "" && draft.redirectUri.trim() !== "";

  return (
    <Panel
      title="Trusted apps"
      description="Apps your people can sign in to without setting a spending limit. A trusted app can read their name and email, and spend up to their whole balance."
      actions={can("manage_keys") ? <Button size="sm" onClick={() => setDraft({ name: "", redirectUri: "" })}>Trust an app</Button> : undefined}
      className="mt-10"
    >
      <Table
        caption="Trusted apps"
        rows={apps}
        rowKey={(app) => app.id}
        empty="No trusted apps yet. People can still sign in to any app, with a spending limit."
        columns={[
          {
            key: "name", header: "App",
            cell: (app) => (
              <>
                <span className="font-medium">{app.name}</span>
                <span className="block break-all font-mono text-caption text-muted-foreground">{app.redirect_uri}</span>
              </>
            ),
          },
          { key: "added", header: "Added", cell: (app) => <When at={app.created_at} />, mono: true, align: "right", wide: true },
          ...(can("manage_keys") ? [{ key: "act", header: "", align: "right" as const, cell: (app: TrustedApp) => <Button size="sm" variant="ghost" aria-label={`Remove ${app.name}`} onClick={() => setRemoving(app)}>Remove</Button> }] : []),
        ]}
      />

      <Sheet open={draft !== null} onOpenChange={(open) => !open && close()} title="Trust an app" description="Only add one that you or people you know run.">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Name" hint="People see this when they sign in.">
            <Input value={draft?.name ?? ""} onChange={(event) => setDraft((current) => current && { ...current, name: event.target.value })} maxLength={60} required autoFocus />
          </Field>
          <Field label="Return address" hint="The full address the app sends people back to after they sign in. Whoever built it can tell you.">
            <Input value={draft?.redirectUri ?? ""} onChange={(event) => setDraft((current) => current && { ...current, redirectUri: event.target.value })} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://app.example.com/callback" maxLength={500} required className="font-mono" />
          </Field>
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <Button type="submit" variant="primary" disabled={busy || !ready}>{busy ? "Adding…" : "Trust app"}</Button>
        </form>
      </Sheet>

      <Sheet open={removing !== null} onOpenChange={(open) => !open && close()} title={`Stop trusting “${removing?.name ?? ""}”?`} description="Everyone signed in to it is signed out of it now. They can sign in again, with a spending limit.">
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={close}>Keep it</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => removing && void run(() => remove(removing.id))}>{busy ? "Removing…" : "Stop trusting"}</Button>
        </div>
      </Sheet>
    </Panel>
  );
}
