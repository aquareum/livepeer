"use client";

import type { ApiKey } from "@livepeer/api-client/types";
import { answered, Button, HandOver, MAKING_TITLE, MakingCard, PillChoice, useShownOnce } from "@livepeer/ui";
import { useState } from "react";

import { KeyCutting, useCutting } from "./key-cutting";
import { KeyMark } from "./key-mark";
import { CUT_MS, cutsOf } from "./key-shape";
import { Written } from "./new-key";

export interface ReplaceKeyProps<Replaced> {
  of: Pick<ApiKey, "label" | "prefix">;
  /** With `keepOld` the old key works for another day. */
  replace: (keepOld: boolean) => Promise<{ replaced: Replaced; prefix: string; secret: string } | { refused: string }>;
  /** `key` is the picture of the key, where it is on the screen. */
  close: (replaced: Replaced | null, key: HTMLElement | null) => void;
}

type Old = "stops" | "stays";

/** Gives a key a new secret, where the list of them is: the old key is there until the new one is cut in its place. */
export function ReplaceKey<Replaced>({ of: key, replace, close }: ReplaceKeyProps<Replaced>) {
  const [old, setOld] = useState<Old>("stops");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ replaced: Replaced; prefix: string; secret: string } | null>(null);
  const once = useShownOnce(made?.secret ?? null);
  const ms = useCutting(made !== null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    const outcome = await answered(replace(old === "stays")).catch(() => ({ refused: "It isn’t known whether the key was replaced. Reload the page to see how it stands." }));
    setBusy(false);
    if ("refused" in outcome) setError(outcome.refused);
    else setMade(outcome);
  };
  const leave = (picture: HTMLElement | null) => {
    if (once.mayClose()) close(made?.replaced ?? null, picture);
  };
  return (
    <MakingCard
      label="Replace key"
      busy={busy}
      onClose={leave}
      picture={<span className="block w-[200px] md:w-[272px]">{made ? <KeyCutting prefix={made.prefix} name={key.label} ms={ms} /> : <KeyMark cuts={cutsOf(key.prefix)} name={key.label} className="w-full" />}</span>}
    >
      {(done) => made ? (
        <HandOver
          once={once}
          title={key.label}
          says="Copy it now. This is the only time it’s shown."
          after="Your key is ready. Keep your copy somewhere safe."
          loses="Not copied yet. Close anyway, and you’d have to replace it again."
          copyLabel="Copy key"
          onDone={done}
        >
          {once.settled ? <>{made.prefix}<span aria-hidden>{"•".repeat(made.secret.length - made.prefix.length)}</span></> : <Written secret={made.secret} from={made.prefix.length} share={ms / CUT_MS} />}
        </HandOver>
      ) : (
        <>
          <h2 tabIndex={-1} className={`${MAKING_TITLE} [overflow-wrap:anywhere] md:pr-10`}>Replace “{key.label}”</h2>
          <p className="mt-2 text-[14px] text-muted-foreground">You get a new key with the same name, limits and history. When should the old one stop?</p>
          <PillChoice<Old> legend="When the old key stops" options={[{ value: "stops", label: "Right away" }, { value: "stays", label: "In 24 hours" }]} value={old} onValueChange={setOld} className="mt-4" />
          <p className="mt-3 text-[13px] text-muted-foreground">{old === "stops" ? "Choose this if someone may have seen it. Anything using it stops working until it has the new one." : "Both work for a day, so you can switch over without a break."}</p>
          {error ? <p role="alert" className="mt-2 text-[13px] text-destructive">{error}</p> : null}
          <Button size="lg" variant="primary" className="mt-5 w-full" disabled={busy} onClick={() => void submit()}>{busy ? "Replacing…" : "Replace key"}</Button>
        </>
      )}
    </MakingCard>
  );
}
