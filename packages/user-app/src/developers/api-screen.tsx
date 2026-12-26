"use client";

import type { ApiKey, CreatedApiKey } from "@livepeer/api-client/types";
import { Badge, Button, Card, EmptyState, Field, Input, RollingNumber, Sheet, cn } from "@livepeer/ui";
import { KeyRound, Plus } from "lucide-react";
import { useState, type FormEvent } from "react";

import { useAppAvailable } from "../shell/app-available";
import { useCredits } from "../shell/credits";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { useApiViewBase } from "./api-view";
import { CodeBlock, CopyButton } from "./code-block";
import type { DeveloperSurfaces } from "./describe";
import { BudgetField, SharedKeys, dollarsOf, type SharedKeysProps } from "./shared-keys";
import { UseAKey, type UseAKeyProps } from "./use-a-key";

/** A key on the list, and whose it is. */
export interface KeyRow extends ApiKey {
  /** Null for the reader's own. */
  owner: KeyOwner | null;
  /** In the account the reader is using, so revoked as their own. */
  own: boolean;
}

interface KeyOwner {
  name: string;
  href: string;
}

/** The keys someone sees, and what they may do with them. */
export interface KeyList {
  keys: KeyRow[];
  /** The team's, for someone who runs the instance. Each then says whose it is. */
  everyone: boolean;
  /** Whose a new key is: the workspace the reader is using, or null for themself. */
  account: KeyOwner | null;
  /** In a workspace, the name of it for a member who may not make its keys. Null for anyone who may. */
  keptBy: string | null;
  /** A new key, or the words to show when it wasn't made. */
  create: (label: string) => Promise<{ key: CreatedApiKey } | { refused: string }>;
  /** The reader's own. */
  revoke: (id: string) => Promise<ApiKey | null>;
  /** Someone else's. Null for a reader who may not. */
  revokeOthers: ((id: string) => Promise<ApiKey | null>) | null;
  /** The instance's own keys, for those who run it. Null for anyone else, and where the instance can't have any. */
  shared: SharedKeysProps | null;
}

export interface ApiScreenProps {
  /** Null for a visitor, who signs in to make one. */
  list: KeyList | null;
  signInHref: string;
  surfaces: DeveloperSurfaces;
  use: Omit<UseAKeyProps, "secret">;
}

const date = (value: string | null) => (value ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value)) : "Never");

/**
 * Everything it takes to call the instance: its address, a key, and a call that works with it. A key that was just made is
 * shown in that call, since it is never shown again.
 */
export function ApiScreen({ list, signInHref, surfaces, use }: ApiScreenProps) {
  const Link = useLink();
  const app = useAppAvailable();
  const base = useApiViewBase();
  const { credits } = useCredits();
  const { ownerPays, balance } = useMoney();
  return (
    <div className="flex flex-col gap-8">
      {/* With no app this is the front door, so a signed-in person also sees what they have to spend. */}
      {!app && list && base === "/developers" ? (
        <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4">
          <p className="text-body font-semibold">{ownerPays ? balance(credits) : <><span className="font-mono"><RollingNumber value={credits} /></span> credits</>}</p>
          <Link href="/settings/usage" className="text-body text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground">See what you’ve used</Link>
        </Card>
      ) : null}
      {surfaces.api ? <Address of={use.origin} /> : null}
      {list ? <Keys list={list} use={surfaces.api ? use : null} /> : <EmptyState icon={KeyRound} title="Sign in to make a key" body="A key lets your own code or an agent call this instance as you." action={<Button asChild variant="primary"><a href={signInHref}>Sign in</a></Button>} />}
      {surfaces.mcp ? (
        <p className={cn("text-caption text-muted-foreground", surfaces.api && "order-last")}>
          Using Claude, Grok Build or another agent? <Link href={base === "/console" ? "/console/connect" : "/studio/connect"} className="text-foreground underline underline-offset-2">Connect it</Link> without a key.
        </p>
      ) : null}
      {surfaces.api ? <section>
        <h2 className="mb-3 text-body font-semibold">Use a key</h2>
        <UseAKey {...use} />
        {use.call ? (
          <p className="mt-3 text-caption text-muted-foreground">
            Try other models in the <Link href={`${base}/playground`} className="text-foreground underline underline-offset-2">Playground</Link>, and copy the code from there.
          </p>
        ) : null}
      </section> : null}
    </div>
  );
}

/** Where calls to the instance go: the other half, with a key, of connecting an app to it. */
function Address({ of: origin }: { of: string }) {
  const address = `${origin}/api/v1`;
  return (
    <section>
      <h2 className="text-body font-semibold">API address</h2>
      <p className="mt-0.5 text-caption text-muted-foreground">Your app sends its requests here, with a key.</p>
      <Card className="mt-3 flex items-center gap-2 py-1.5 pl-4 pr-2">
        <code className="min-w-0 flex-1 select-all font-mono text-[12.5px] leading-5 [overflow-wrap:anywhere]">{address}</code>
        <CopyButton text={address} what="the API address" />
      </Card>
    </section>
  );
}

function Keys({ list, use }: { list: KeyList; use: Omit<UseAKeyProps, "secret"> | null }) {
  const Link = useLink();
  const app = useAppAvailable();
  const { ownerPays } = useMoney();
  const { everyone, account, keptBy, create, revoke, revokeOthers, shared } = list;
  const [keys, setKeys] = useState(list.keys);
  const [sharedKeys, setSharedKeys] = useState(shared?.keys ?? []);
  const mayShare = shared?.change ?? null;
  const [kind, setKind] = useState<"shared" | "own">(mayShare ? "shared" : "own");
  const [budget, setBudget] = useState("");
  const [creating, setCreating] = useState(false);
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [created, setCreated] = useState<Pick<CreatedApiKey, "secret"> | null>(null);
  const [revoking, setRevoking] = useState<KeyRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const budgetUsd = dollarsOf(budget);
      if (kind === "shared" && mayShare && budgetUsd !== null) {
        const outcome = await mayShare.create(label.trim(), budgetUsd);
        if ("refused" in outcome) return setError(outcome.refused);
        setSharedKeys((current) => [outcome.row, ...current]);
        setCreated({ secret: outcome.secret });
        setLabel("");
        setBudget("");
        return;
      }
      const outcome = await create(label.trim());
      if ("refused" in outcome) return setError(outcome.refused);
      const { secret: _secret, ...listed } = outcome.key;
      setKeys((current) => [{ ...listed, owner: account, own: true }, ...current]);
      setCreated(outcome.key);
      setLabel("");
    } catch {
      setError("The key wasn't created. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const close = () => {
    setCreating(false);
    setCreated(null);
    setRevoking(null);
    setError(null);
  };
  const confirmRevoke = async () => {
    const by = revoking?.own ? revoke : revokeOthers;
    if (!revoking || !by) return;
    setBusy(true);
    const result = await by(revoking.id).catch(() => null);
    setBusy(false);
    if (!result) return setError("The key wasn't revoked. Try again.");
    setKeys((current) => current.map((key) => (key.id === result.id ? { ...key, status: result.status, revoked_by: result.revoked_by } : key)));
    close();
  };

  const newKey = keptBy === null || mayShare ? <Button variant="primary" size="sm" onClick={() => setCreating(true)}><Plus />New key</Button> : null;
  return (
    <section>
      {keys.some((key) => key.own && key.status === "suspended") ? (
        <p role="status" className="mb-4 rounded-md border border-hairline px-4 py-3 text-caption text-subtle-foreground">
          Your account is suspended, so your keys don’t work for now. They work again when it is resumed.
        </p>
      ) : null}
      {shared ? (
        <div className="mb-8">
          <SharedKeys keys={sharedKeys} change={shared.change} newKey={newKey} onChange={(row) => setSharedKeys((current) => current.map((key) => (key.id === row.id ? row : key)))} />
        </div>
      ) : null}
      <div className="mb-3 flex items-end justify-between gap-4">
        <div>
          <h2 className="text-body font-semibold">{shared ? "Personal keys" : "Keys"}</h2>
          <p className="mt-0.5 text-caption text-muted-foreground">
            {everyone ? `Each spends its owner’s ${ownerPays ? "budget" : "credits"}.` : `A key acts as you: it spends your ${ownerPays ? "budget" : "credits"}${app ? " and sees your library" : ""}.`}
          </p>
        </div>
        {shared ? null : newKey}
      </div>
      {keptBy !== null && !everyone ? (
        <EmptyState icon={KeyRound} title="Keys are made by owners and admins" body={`An API key spends ${keptBy}'s credit, so only its owner and admins can make or see them. Ask one of them for a key, or switch to your personal account to make your own.`} />
      ) : keys.length === 0 && shared ? (
        <Card className="px-4 py-3 text-caption text-muted-foreground">No personal keys yet.</Card>
      ) : keys.length === 0 ? (
        <EmptyState icon={KeyRound} title="No keys yet" body="Make one to call this instance from your own code or an agent." />
      ) : (
        <Card className="overflow-hidden">
          <table className="w-full table-fixed border-collapse text-left text-[13px]">
            <caption className="sr-only">API keys</caption>
            <thead>
              <tr className="border-b border-hairline text-[11px] uppercase tracking-[0.04em] text-subtle-foreground">
                <th scope="col" className="h-9 px-4 font-medium">Key</th>
                {everyone ? <th scope="col" className="hidden h-9 px-4 font-medium md:table-cell">Belongs to</th> : null}
                <th scope="col" className="hidden h-9 px-4 font-medium sm:table-cell">Made</th>
                <th scope="col" className="hidden h-9 px-4 font-medium sm:table-cell">Last used</th>
                <th scope="col" className="h-9 w-[104px] px-4"><span className="sr-only">Revoke</span></th>
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {keys.map((key) => {
                const owner = key.owner ? <Link href={key.owner.href} className="underline-offset-2 hover:underline">{key.owner.name}</Link> : "You";
                return (
                  <tr key={key.id}>
                    <td className="px-4 py-2.5">
                      <span className="flex flex-wrap items-center gap-x-2 font-medium">
                        <span className="truncate">{key.label}</span>
                        {key.status === "revoked" ? <Badge tone="warn">{key.revoked_by === "operator" ? "Revoked by the service" : "Revoked"}</Badge> : null}
                        {key.status === "suspended" ? <Badge tone="warn">Suspended</Badge> : null}
                      </span>
                      <span className="block truncate font-mono text-[11px] text-subtle-foreground">{key.prefix}…{key.created_by ? ` · made by ${key.created_by}` : ""}</span>
                      {/* A narrow screen has no room for the other columns, so what matters of them goes under the name. */}
                      <span className="block truncate text-caption text-muted-foreground md:hidden">{everyone ? <>{owner}<span className="sm:hidden"> · </span></> : null}<span className="sm:hidden">{key.last_used_at ? `${everyone ? "used" : "Used"} ${date(key.last_used_at)}` : everyone ? "never used" : "Never used"}</span></span>
                    </td>
                    {everyone ? <td className="hidden truncate px-4 md:table-cell">{owner}</td> : null}
                    <td className="hidden px-4 text-muted-foreground sm:table-cell">{date(key.created_at)}</td>
                    <td className="hidden px-4 text-muted-foreground sm:table-cell">{date(key.last_used_at)}</td>
                    <td className="px-2 text-right">{key.status !== "revoked" && (key.own || revokeOthers) ? <Button variant="ghost" size="sm" onClick={() => setRevoking(key)}>Revoke</Button> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </Card>
      )}

      <Sheet open={creating} onOpenChange={(open) => !open && close()} title={created ? "Copy your key now" : "New key"} description={created ? "This is the only time it's shown. Store it somewhere safe." : "Name it after where it will be used."}>
        {created ? (
          <div className="flex min-w-0 flex-col gap-4">
            <CodeBlock code={created.secret} />
            {use ? (
              <div className="min-w-0">
                <p className="mb-2 text-caption font-medium">Or copy it in a call that’s ready to run</p>
                <UseAKey {...use} secret={created.secret} />
              </div>
            ) : null}
            <Button variant="primary" onClick={close}>Done</Button>
          </div>
        ) : (
          <form onSubmit={submit} className="flex flex-col gap-4">
            {mayShare && shared && keptBy === null ? (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-caption font-medium">What’s it for?</legend>
                <Purpose checked={kind === "shared"} onChoose={() => setKind("shared")} title="An app or backend" body={`Belongs to ${shared.instance}, with a budget of its own. It keeps working if whoever made it leaves.`} />
                <Purpose checked={kind === "own"} onChoose={() => setKind("own")} title={account ? account.name : "Just me"} body={account ? `Spends ${account.name}’s ${ownerPays ? "budget" : "credits"}.` : `Spends your own ${ownerPays ? "budget" : "credits"}, and stops if your account does.`} />
              </fieldset>
            ) : null}
            <Field label="Name"><Input value={label} onChange={(event) => setLabel(event.target.value)} placeholder={kind === "shared" ? "Website backend" : "My laptop"} maxLength={60} autoFocus required /></Field>
            {kind === "shared" ? <BudgetField label="Budget in dollars" hint="The key stops once this is spent. It comes out of your funding, and you can add more later." value={budget} onChange={setBudget} /> : null}
            {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null}
            <Button type="submit" variant="primary" disabled={busy || label.trim() === "" || (kind === "shared" && dollarsOf(budget) === null)}>{busy ? "Creating…" : "Create key"}</Button>
          </form>
        )}
      </Sheet>

      <Sheet
        open={revoking !== null}
        onOpenChange={(open) => !open && close()}
        title={`Revoke “${revoking?.label ?? ""}”?`}
        description={`Anything using this key stops working straight away${revoking?.owner && !revoking.own ? `, and ${revoking.owner.name} sees that the service revoked it` : ""}. This can't be undone.`}
      >
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={close}>Keep it</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => void confirmRevoke()}>{busy ? "Revoking…" : "Revoke key"}</Button>
        </div>
      </Sheet>
    </section>
  );
}

/** One answer to what a key is for, with what choosing it means. */
function Purpose({ checked, onChoose, title, body }: { checked: boolean; onChoose: () => void; title: string; body: string }) {
  return (
    <label className={cn("flex cursor-pointer gap-3 rounded-md border px-3 py-2.5 transition-colors", checked ? "border-foreground" : "border-hairline hover:border-muted-foreground")}>
      <input type="radio" name="key-purpose" className="mt-0.5 accent-foreground" checked={checked} onChange={onChoose} />
      <span>
        <span className="block text-[13px] font-medium">{title}</span>
        <span className="mt-0.5 block text-caption text-muted-foreground">{body}</span>
      </span>
    </label>
  );
}
