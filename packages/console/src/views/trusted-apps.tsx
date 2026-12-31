"use client";

import type { TrustedApp } from "@livepeer/api-client";
import { answered, Button, Field, Input, Sheet } from "@livepeer/ui";
import { useState, type FormEvent } from "react";

import { moment } from "../components/format";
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

/** The apps the owner runs beside the instance. People go straight in to one, so it is called theirs, not trusted. */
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
    const result = await answered(change()).catch((): Changed => ({ ok: false, error: "That didn’t go through. Try again." }));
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
      title="Your apps"
      description="Apps you run that people sign in to with their account here. They go straight in, without being asked. The app can read their name and email, and spend up to their whole balance."
      actions={can("manage_keys") ? <Button size="sm" onClick={() => setDraft({ name: "", redirectUri: "" })}>Add an app</Button> : undefined}
      className="mt-10"
    >
      <Table
        caption="Your apps"
        rows={apps}
        rowKey={(app) => app.id}
        empty="None yet. An app with its own accounts doesn’t need to be here. It uses an API key."
        columns={[
          {
            key: "name", header: "App", sort: (app) => app.name,
            cell: (app) => (
              <>
                <span className="font-medium">{app.name}</span>
                <span className="block break-all font-mono text-caption text-muted-foreground">{app.redirect_uri}</span>
              </>
            ),
          },
          { key: "added", header: "Added", sort: (app) => moment(app.created_at), cell: (app) => <When at={app.created_at} />, mono: true, align: "right", wide: true },
          ...(can("manage_keys") ? [{ key: "act", header: "", align: "right" as const, cell: (app: TrustedApp) => <Button size="sm" variant="ghost" aria-label={`Remove ${app.name}`} onClick={() => setRemoving(app)}>Remove</Button> }] : []),
        ]}
      />

      <Sheet open={draft !== null} onOpenChange={(open) => !open && close()} title="Add an app" description="Only add one you run. It can use the account of anyone who signs in to it.">
        <form onSubmit={submit} className="flex flex-col gap-4">
          <Field label="Name" hint="The sign-in page says this, as in “Sign in to Livepeer Studio”.">
            <Input value={draft?.name ?? ""} onChange={(event) => setDraft((current) => current && { ...current, name: event.target.value })} maxLength={60} required autoFocus />
          </Field>
          <Field label="Return address" hint="The full address the app sends people back to after they sign in. Whoever built it can tell you.">
            <Input value={draft?.redirectUri ?? ""} onChange={(event) => setDraft((current) => current && { ...current, redirectUri: event.target.value })} inputMode="url" autoCapitalize="none" spellCheck={false} placeholder="https://app.example.com/callback" maxLength={500} required className="font-mono" />
          </Field>
          {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
          <Button type="submit" variant="primary" disabled={busy || !ready}>{busy ? "Adding…" : "Add app"}</Button>
        </form>
      </Sheet>

      <Sheet open={removing !== null} onOpenChange={(open) => !open && close()} title={`Remove “${removing?.name ?? ""}”?`} description="Everyone signed in to it is signed out of it now. Nobody can sign in to it until you add it again.">
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={close}>Keep it</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => removing && void run(() => remove(removing.id))}>{busy ? "Removing…" : "Remove app"}</Button>
        </div>
      </Sheet>
    </Panel>
  );
}
