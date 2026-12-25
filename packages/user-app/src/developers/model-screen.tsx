"use client";

import { makes } from "@livepeer/api-client/makes";
import type { Offering } from "@livepeer/api-client/types";
import { Badge, Button, Card, MakesIcon } from "@livepeer/ui";
import { ArrowLeft, Play } from "lucide-react";
import type { ReactNode } from "react";

import { useAppAvailable } from "../shell/app-available";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { useApiViewBase } from "./api-view";
import { callFor, priceWords, type PlaygroundModel, type RunPrice } from "./playground-model";
import { CallCode } from "./use-a-key";

export interface ModelScreenProps {
  offering: Offering;
  name: string;
  /** What it does, in a line. */
  description: string;
  /** What a run costs whoever is charged for it. */
  price: RunPrice | null;
  /** Where the instance presents it: "Chat, Create". Null for one that isn't on offer here, which only those who run the instance see. */
  placement: string | null;
  /** How it is run. Null for one a single request can't run, and one that isn't on offer. */
  run: PlaygroundModel | null;
  origin: string;
  /** Whether the instance serves its REST API. Without it there is no code to copy. */
  api: boolean;
  /** What the network asks, for whoever sets the price customers pay. Null for anyone else. */
  networkPrice: string | null;
  /** How it has done on this instance, for the people who run it. */
  children?: ReactNode;
}

/** One model: what it does and costs, and a call that runs it. */
export function ModelScreen({ offering, name, description, price, placement, run, origin, api, networkPrice, children }: ModelScreenProps) {
  const Link = useLink();
  const app = useAppAvailable();
  const base = useApiViewBase();
  const money = useMoney();
  const offered = placement !== null;
  const inConsole = base === "/console";
  const facts = [
    { term: networkPrice ? "Customers pay" : "Price", detail: priceWords(price, money) },
    ...(networkPrice ? [{ term: "The network asks", detail: `${price?.most && price.most > price.credits ? "from " : ""}${networkPrice}` }] : []),
    { term: "Ready now", detail: `${offering.ready_count} of ${offering.runner_count} ${offering.runner_count === 1 ? "runner" : "runners"}` },
    ...(app && offered ? [{ term: "In the app", detail: placement }] : []),
  ];
  return (
    <div className="flex max-w-[860px] flex-col">
      {/* In the app, the tab above leads back. */}
      {inConsole ? <Link href={`${base}/models`} className="mb-4 inline-flex items-center gap-1.5 self-start text-[13px] text-muted-foreground hover:text-foreground"><ArrowLeft className="size-3.5" />Models</Link> : null}
      <div className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3">
        <MakesIcon makes={makes(offering.app)} className="size-10 rounded-[11px] [&_svg]:size-5" />
        <div className="min-w-0 grow basis-[240px]">
          {/* The console's page is already titled with the name. */}
          <div className="flex flex-wrap items-center gap-2">
            {inConsole ? <p className="text-body">{description}</p> : <h2 className="text-body font-semibold">{name}</h2>}
            {offered ? null : <Badge tone="warn">Not offered</Badge>}
            {offering.stale ? <Badge tone="warn">Stale</Badge> : null}
          </div>
          {inConsole ? null : <p className="text-body text-muted-foreground">{description}</p>}
          <p className="mt-0.5 select-all font-mono text-[12px] text-subtle-foreground [overflow-wrap:anywhere]">{offering.app}</p>
        </div>
        {run ? <Button asChild variant="primary" size="sm"><Link href={`${base}/playground?model=${offering.app}`}><Play />Open in Playground</Link></Button> : null}
      </div>

      <Card className="mb-8">
        <dl className="divide-y divide-hairline">
          {facts.map(({ term, detail }) => (
            <div key={term} className="flex items-baseline justify-between gap-4 px-4 py-2.5 text-[13px]">
              <dt className="shrink-0 text-muted-foreground">{term}</dt>
              <dd className="text-right font-mono text-[12px]">{detail}</dd>
            </div>
          ))}
        </dl>
      </Card>

      {run && !api ? null : (
        <section className="mb-8 min-w-0">
          <h2 className="mb-1 text-body font-semibold">Call it</h2>
          {run ? (
            <>
              <p className="mb-3 text-caption text-muted-foreground">
                Put your key in <code className="font-mono">API_KEY</code>. <Link href={inConsole ? "/console/api" : "/developers"} className="text-foreground underline underline-offset-2">Make a key</Link> if you don’t have one.
                {run.makes ? null : " The network doesn’t say what each model takes, so this one may need other fields."}
              </p>
              <CallCode call={callFor(run, run.request)} origin={origin} />
            </>
          ) : (
            <p className="text-caption text-muted-foreground">{offered ? "It only opens a live session, so a single request can’t run it and there is no call to copy." : "It isn’t offered here, so it can’t be called."}</p>
          )}
        </section>
      )}
      {children}
    </div>
  );
}
