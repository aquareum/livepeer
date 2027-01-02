"use client";

import type { KeyRules } from "@livepeer/api-client";
import type { ApiKey, CreatedApiKey } from "@livepeer/api-client/types";
import { answered, Badge, Button, Card, EmptyState, MakesRoom, RollingNumber, Sheet, SortHeading, cn, lift, pressed, sortRows, type Sorting, type SortValue } from "@livepeer/ui";
import { Ban, KeyRound, Pencil, Plus, RefreshCw, SlidersHorizontal } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { spentLines, type TypedLimits } from "../connect/limit-fields";
import { useAppAvailable } from "../shell/app-available";
import { useCredits } from "../shell/credits";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { useApiViewBase } from "./api-view";
import { ConfirmFirst, type Confirming, type KeyErrand } from "./confirm-first";
import { CopyButton } from "./code-block";
import type { DeveloperSurfaces } from "./describe";
import { EditKey } from "./edit-key";
import { FirstCallLine, useFirstCall } from "./first-call";
import { KeyCell } from "./key-cell";
import { lastUsedWords } from "./key-ends";
import { KeyMenu } from "./key-menu";
import { hasTerms, KeyAccess, KeyDetails, OldKeyBadge, type KeyModel, type KeyTerms } from "./key-terms";
import { KeyRulesForm, hasPassed, hasRules, rulesWords, type KeyRulesSheetProps } from "./key-rules";
import { NewKey, type NewKeyProps } from "./new-key";
import { ReplaceKey, type ReplaceKeyProps } from "./replace-key";
import { SharedKeys, type FreshKey, type SharedKeyRow, type SharedKeysProps } from "./shared-keys";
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

/** What pressing a column's name orders the keys by. */
const SORTS: Readonly<Record<string, (key: KeyRow) => SortValue>> = {
  key: (key) => key.label,
  owner: (key) => key.owner?.name ?? "You",
  spent: (key) => key.spending?.spent_credits,
  made: (key) => Date.parse(key.created_at),
  used: (key) => (key.last_used_at ? Date.parse(key.last_used_at) : null),
};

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
  create: (label: string, limits: TypedLimits, terms: KeyTerms) => Promise<{ key: CreatedApiKey } | { refused: string }>;
  /** How one of the reader's own stands now. Asked while waiting to see a new one used. */
  read: (id: string) => Promise<ApiKey | null>;
  /** The reader's own. */
  revoke: (id: string) => Promise<ApiKey | null>;
  /** What one of the reader's own is held to: what it may spend, as typed, and when it ends and what it may run. What is left out of `terms` stays as it is. */
  edit: (id: string, typed: Partial<TypedLimits> | null, terms: Partial<KeyTerms>) => Promise<{ key: ApiKey } | { refused: string }>;
  /** A new key in the place of one of the reader's own. With `keepOld` the old one works for another day. */
  replace: (id: string, keepOld: boolean) => Promise<{ key: CreatedApiKey } | { refused: string }>;
  /** The models on offer, for holding a key to some of them. */
  models: KeyModel[];
  /** What everyone's own keys are held to. */
  rules: KeyRules;
  /** Changes that. Null for a reader who may not. */
  setRules: KeyRulesSheetProps["save"] | null;
  /** Someone else's. Null for a reader who may not. */
  revokeOthers: ((id: string) => Promise<ApiKey | null>) | null;
  /** The instance's own keys, for those who run it. Null for anyone else, and where the instance can't have any. */
  shared: SharedKeysProps | null;
  /** Where someone has to confirm it is them before a key is made or replaced. Left out where they needn't. */
  confirming?: Confirming;
}

export interface ApiScreenProps {
  /** Null for a visitor, who signs in to make one. */
  list: KeyList | null;
  signInHref: string;
  surfaces: DeveloperSurfaces;
  use: Omit<UseAKeyProps, "secret">;
}

const date = (value: string | null) => (value ? new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" }).format(new Date(value)) : "Not used yet");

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
      {!app && list && base === "/developers" && Number.isFinite(credits) ? (
        <Card className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 px-5 py-4">
          <p className="text-body font-semibold">{ownerPays ? balance(credits) : <><span className="font-mono"><RollingNumber value={credits} /></span> credits</>}</p>
          <Link href="/settings/usage" className="text-body text-muted-foreground underline underline-offset-2 transition-colors hover:text-foreground">See what you’ve used</Link>
        </Card>
      ) : null}
      {/* The console has it in the page's bar. */}
      {surfaces.api && base !== "/console" ? <Address of={use.origin} /> : null}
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
      <p className="mt-0.5 text-caption text-muted-foreground">Your app sends its requests here, with a key. It also works as the base URL in apps made for OpenAI.</p>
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
  const money = useMoney();
  const { ownerPays, creditsPerUsd } = money;
  const { everyone, account, keptBy, create, read, revoke, edit, replace, models, revokeOthers, shared, setRules, confirming } = list;
  const { rules } = list;
  const [keys, setKeys] = useState(list.keys);
  const [ruling, setRuling] = useState(false);
  // Every key is read again as new rules leave it.
  const held = JSON.stringify(rules);
  const [heldTo, setHeldTo] = useState(held);
  if (heldTo !== held) {
    setHeldTo(held);
    setKeys(list.keys);
  }
  const [sharedKeys, setSharedKeys] = useState(shared?.keys ?? []);
  const mayShare = shared?.change ?? null;
  // Back from confirming it is them, they go on with what they were doing.
  const resumed = confirming?.resume ?? null;
  const [creating, setCreating] = useState(resumed === "new");
  const [unconfirmed, setUnconfirmed] = useState<KeyErrand | null>(null);
  const [busy, setBusy] = useState(false);
  const [revoking, setRevoking] = useState<KeyRow | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<KeyRow | null>(null);
  const [replacing, setReplacing] = useState<{ kind: "own"; row: KeyRow } | { kind: "shared"; row: SharedKeyRow } | null>(() => {
    const row = list.keys.find((key) => key.id === resumed && key.own && key.status !== "revoked");
    return row ? { kind: "own", row } : null;
  });
  /** Opens the card a key is made or replaced on, once its person has confirmed. */
  const go = (errand: KeyErrand, open: () => void) => (confirming && !confirming.holds() ? setUnconfirmed(errand) : open());

  const [sorting, setSorting] = useState<Sorting | null>(null);
  const by = sorting && SORTS[sorting.key];
  const listed = by ? sortRows(keys, by, sorting.descending) : keys;
  const heading = (name: string) => ({ name, sorting, onSort: () => setSorting(pressed(sorting, name, keys.map((key) => SORTS[name]?.(key)))) });

  // The key made last, from when it is made: on its card first, and then on the list.
  const [fresh, setFresh] = useState<(FreshKey & { kind: "own" | "shared" }) | null>(null);
  const [used, setUsed] = useState<ApiKey | null>(null);
  const ofFresh = (id: string) => (fresh?.kind === "shared" && mayShare ? mayShare.read(id) : read(id));
  useFirstCall<ApiKey>(fresh?.id ?? null, ofFresh, (key) => {
    setUsed(key);
    setKeys((current) => current.map((row) => (row.id === key.id ? { ...row, ...key } : row)));
    setSharedKeys((current) => current.map((row) => (row.id === key.id ? { ...row, ...key } : row)));
  });
  const firstCall = used?.id === fresh?.id ? (used?.first_call ?? null) : null;
  // What is known of it by the time it goes on the list.
  const known = <Key extends ApiKey>(key: Key): Key => (used?.id === key.id ? { ...key, ...used } : key);

  // A key that was just made is put on the list when its surface closes, which is when it goes there.
  const add = useRef<(known: <Key extends ApiKey>(key: Key) => Key) => void>(() => {});
  const landing = useRef<{ id: string; land: (to: HTMLElement | null) => void } | null>(null);
  const section = useRef<HTMLElement>(null);
  const opener = useRef<HTMLButtonElement>(null);

  /** A gateway from before this says nothing of a key's first call, so there is nothing to wait for. */
  const watch = (kind: "own" | "shared", key: ApiKey) => setFresh(key.first_call === undefined ? null : { kind, id: key.id, calling: false });
  const make: NewKeyProps["make"] = async (kind, name, amountUsd, terms) => {
    if (kind === "shared" && mayShare) {
      const outcome = await mayShare.create(name, amountUsd ?? 0, terms);
      if ("refused" in outcome) return outcome;
      add.current = (known) => setSharedKeys((current) => [known(outcome.row), ...current]);
      watch("shared", outcome.row);
      return { made: { id: outcome.row.id, prefix: outcome.row.prefix, secret: outcome.secret } };
    }
    const outcome = await create(name, { month: amountUsd === null ? "" : String(ownerPays ? amountUsd : Math.round(amountUsd * creditsPerUsd)), day: "" }, terms);
    if ("refused" in outcome) return outcome;
    const { secret, ...listed } = outcome.key;
    add.current = (known) => setKeys((current) => [{ ...known(listed), owner: account, own: true }, ...current]);
    watch("own", listed);
    return { made: { id: listed.id, prefix: listed.prefix, secret } };
  };
  const putAway: NewKeyProps["close"] = (made, key, calling) => {
    if (made && key) landing.current = { id: made.id, land: lift(key) };
    if (made) add.current(known);
    setFresh((current) => current && { ...current, calling });
    setCreating(false);
  };
  const changeShared = (row: SharedKeyRow) => setSharedKeys((current) => current.map((key) => (key.id === row.id ? row : key)));
  const cut: ReplaceKeyProps<() => void>["replace"] = async (keepOld) => {
    if (replacing?.kind === "shared" && mayShare) {
      const outcome = await mayShare.replace(replacing.row.id, keepOld);
      return "refused" in outcome ? outcome : { replaced: () => changeShared(outcome.row), prefix: outcome.row.prefix, secret: outcome.secret };
    }
    const outcome = await replace(replacing?.row.id ?? "", keepOld);
    if ("refused" in outcome) return outcome;
    const { secret, ...changed } = outcome.key;
    return { replaced: () => setKeys((current) => current.map((key) => (key.id === changed.id ? { ...key, ...changed } : key))), prefix: changed.prefix, secret };
  };
  const putBack: ReplaceKeyProps<() => void>["close"] = (show, key) => {
    if (show && key && replacing) landing.current = { id: replacing.row.id, land: lift(key) };
    show?.();
    setReplacing(null);
  };
  // The column is there once a key has something to say in it, and when a key was made gives way to it.
  const terms = keys.some(hasTerms);
  const made = terms ? "@6xl:table-cell" : "@4xl:table-cell";
  const making = creating || replacing !== null;
  useLayoutEffect(() => {
    if (making || !landing.current) return;
    const { id, land } = landing.current;
    landing.current = null;
    land(section.current?.querySelector<HTMLElement>(`[data-key="${CSS.escape(id)}"]`) ?? null);
  }, [making]);
  // The button is off while the surface is open, so it can only be given the focus back afterwards.
  const wasCreating = useRef(false);
  useEffect(() => {
    if (wasCreating.current && !creating) opener.current?.focus({ preventScroll: true });
    wasCreating.current = creating;
  }, [creating]);
  const close = () => {
    setRevoking(null);
    setError(null);
  };
  const confirmRevoke = async () => {
    const by = revoking?.own ? revoke : revokeOthers;
    if (!revoking || !by) return;
    setBusy(true);
    const result = await answered(by(revoking.id)).catch(() => null);
    setBusy(false);
    if (!result) return setError("The key wasn't revoked. Try again.");
    setKeys((current) => current.map((key) => (key.id === result.id ? { ...key, status: result.status, revoked_by: result.revoked_by } : key)));
    close();
  };

  const newKey = keptBy === null || mayShare ? <Button variant="primary" size="sm" ref={opener} disabled={making} onClick={() => go("new", () => setCreating(true))}><Plus />New key</Button> : null;
  return (
    <section ref={section}>
      <MakesRoom surface={creating ? <NewKey kinds={[...(mayShare ? ["shared" as const] : []), ...(keptBy === null ? ["own" as const] : [])]} workspace={account?.name ?? null} make={make} models={models} rules={rules} use={use} firstCall={firstCall} close={putAway} /> : replacing ? <ReplaceKey key={replacing.row.id} of={replacing.row} replace={cut} close={putBack} /> : null}>
        {keys.some((key) => key.own && key.status === "suspended") ? (
          <p role="status" className="mb-4 rounded-md border border-hairline px-4 py-3 text-caption text-subtle-foreground">
            Your account is suspended, so your keys don’t work for now. They work again when it is resumed.
          </p>
        ) : null}
        {shared ? (
          <div className="mb-8">
            <SharedKeys keys={sharedKeys} change={shared.change} newKey={newKey} fresh={fresh} models={models} onChange={changeShared} onReplace={(row) => setReplacing({ kind: "shared", row })} />
          </div>
        ) : null}
        <div className="mb-3 flex items-end justify-between gap-4">
          <div>
            <h2 className="text-body font-semibold">{shared ? "Personal keys" : "Keys"}</h2>
            <p className="mt-0.5 text-caption text-muted-foreground">
              {everyone ? `Each spends its owner’s ${ownerPays ? "budget" : "credits"}.` : `A key acts as you: it spends your ${ownerPays ? "budget" : "credits"}${app ? " and sees your library" : ""}.`}
              {hasRules(rules) ? ` ${rulesWords(rules, models, money)}` : null}
            </p>
          </div>
          {setRules ? <Button size="sm" className="shrink-0" onClick={() => setRuling(true)}><SlidersHorizontal />Rules</Button> : null}
          {shared ? null : newKey}
        </div>
        {keptBy !== null && !everyone ? (
          <EmptyState icon={KeyRound} title="Keys are made by owners and admins" body={`An API key spends ${keptBy}'s credit, so only its owner and admins can make or see them. Ask one of them for a key, or switch to your personal account to make your own.`} />
        ) : keys.length === 0 && shared ? (
          <Card className="px-4 py-3 text-caption text-muted-foreground">No personal keys yet.</Card>
        ) : keys.length === 0 ? (
          <EmptyState icon={KeyRound} title="No keys yet" body="Make one to call this instance from your own code or an agent." />
        ) : (
          <Card className="@container overflow-hidden">
            <table className="w-full table-fixed border-collapse text-left text-[13px]">
              <caption className="sr-only">API keys</caption>
              {/* A narrow list has no headings. The row stays, with no height, because it is what gives the columns their widths. */}
              <thead className="@max-lg:[&_th]:h-0 @max-lg:[&_th]:p-0 @max-lg:[&_th>*]:hidden">
                <tr className="border-hairline text-[12px] @lg:border-b text-subtle-foreground">
                  <SortHeading {...heading("key")} className="h-9 px-4 font-medium">Key</SortHeading>
                  {everyone ? <SortHeading {...heading("owner")} className="hidden h-9 w-[140px] px-4 font-medium @3xl:table-cell">Belongs to</SortHeading> : null}
                  <SortHeading {...heading("spent")} className="hidden h-9 w-[190px] px-4 font-medium @4xl:table-cell">Spent</SortHeading>
                  {terms ? <th scope="col" className="hidden h-9 w-[200px] px-4 font-medium @4xl:table-cell">Access</th> : null}
                  <SortHeading {...heading("made")} className={cn("hidden h-9 w-[124px] px-4 font-medium", made)}>Made</SortHeading>
                  <SortHeading {...heading("used")} className="hidden h-9 w-[124px] px-4 font-medium @3xl:table-cell">Last used</SortHeading>
                  <th scope="col" className="h-9 w-[52px] px-2"><span className="sr-only">Change</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline">
                {listed.map((key) => {
                  const spent = key.spending ? spentLines(key.spending, money).map((line) => <span key={line} className="block whitespace-nowrap">{line}</span>) : null;
                  const owner = key.owner ? <Link href={key.owner.href} className="underline-offset-2 hover:underline">{key.owner.name}</Link> : "You";
                  return (
                    <tr key={key.id}>
                      <td className="py-3.5 pl-4 pr-1 @lg:py-2.5 @lg:pr-4"><KeyCell of={key}>
                        <span className="flex flex-wrap items-center gap-x-2 font-medium">
                          <span className="truncate">{key.label}</span>
                          {key.status === "revoked" ? <Badge tone="warn">{key.revoked_by === "operator" ? "Revoked by the service" : "Revoked"}</Badge> : null}
                          {key.status === "expired" ? <Badge tone="warn">Ended</Badge> : <OldKeyBadge of={key} />}
                          {key.status === "suspended" ? <Badge tone="warn">Suspended</Badge> : null}
                        </span>
                        <KeyDetails of={key} models={models} />
                        {key.id === fresh?.id && (key.first_call || fresh.calling) ? <FirstCallLine call={key.first_call} /> : null}
                        {/* A narrow list says whose it is, what it spent and what it is held to. The rest is in the key's menu. */}
                        {key.owner ? <span className="mt-1 block truncate text-muted-foreground @3xl:hidden">{owner}</span> : null}
                        <span className="mt-1 block tabular-nums text-muted-foreground @lg:hidden">{spent}</span>
                        {hasTerms(key) ? <KeyAccess of={key} models={models} className="mt-0.5 text-muted-foreground @lg:hidden" /> : null}
                      </KeyCell></td>
                      {everyone ? <td className="hidden truncate px-4 @3xl:table-cell">{owner}</td> : null}
                      <td className="hidden px-4 tabular-nums text-muted-foreground @4xl:table-cell">{spent}</td>
                      {terms ? <td className="hidden px-4 text-muted-foreground @4xl:table-cell"><KeyAccess of={key} models={models} /></td> : null}
                      <td className={cn("hidden px-4 text-muted-foreground", made)}>{date(key.created_at)}</td>
                      <td className="hidden px-4 text-muted-foreground @3xl:table-cell">{date(key.last_used_at)}</td>
                      <td className="px-2 py-1 text-right">
                        {key.status !== "revoked" ? (
                          <KeyMenu
                            name={key.label}
                            actions={[
                              ...(key.own ? [{ label: "Edit", icon: Pencil, run: () => setEditing(key) }] : []),
                              ...(key.own && (key.status !== "expired" || hasPassed(key.ends_by)) ? [{ label: "Replace", icon: RefreshCw, run: () => go(key.id, () => setReplacing({ kind: "own", row: key })) }] : []),
                              ...(key.own || revokeOthers ? [{ label: "Revoke", icon: Ban, run: () => setRevoking(key), ends: true as const }] : []),
                            ]}
                          />
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </Card>
        )}

      </MakesRoom>

      {confirming ? <ConfirmFirst errand={unconfirmed} confirming={confirming} close={() => setUnconfirmed(null)} /> : null}
      <Sheet open={editing !== null} onOpenChange={(open) => !open && setEditing(null)} title={`Edit “${editing?.label ?? ""}”`}>
        {editing ? (
          <EditKey
            key={editing.id}
            of={editing}
            models={models}
            rules={rules}
            save={async (typed, terms) => (Object.keys({ ...typed, ...terms }).length > 0 ? edit(editing.id, typed, terms) : { key: editing })}
            onSaved={({ key: changed }) => {
              setKeys((current) => current.map((key) => (key.id === changed.id ? { ...key, ...changed } : key)));
              setEditing(null);
            }}
          />
        ) : null}
      </Sheet>
      <Sheet open={ruling} onOpenChange={setRuling} title="Rules for personal keys" description="These apply to every personal key, including the ones people already have. People can make their own keys stricter, not looser.">
        {ruling && setRules ? <KeyRulesForm rules={rules} models={models} save={setRules} onSaved={() => setRuling(false)} /> : null}
      </Sheet>
      <Sheet
        open={revoking !== null}
        onOpenChange={(open) => !open && close()}
        title={`Revoke “${revoking?.label ?? ""}”?`}
        description={`${lastUsedWords(revoking?.last_used_at ?? null)} Anything using this key stops working straight away${revoking?.owner && !revoking.own ? `, and ${revoking.owner.name} sees that the service revoked it` : ""}. This can't be undone.`}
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
