"use client";

import { Playground, askedFor, type PlaygroundProps } from "@livepeer/user-app";

import { createGenerationAction, getRunCostAction, quoteGenerationAction, runCapabilityAction } from "@/lib/actions";

const JOBS = { href: "/studio/settings/usage", label: "Usage" };

/** The playground, whose runs are the person's own and spend as Create does. */
export function ApiPlayground(page: Pick<PlaygroundProps, "models" | "initial" | "origin" | "api" | "madeBefore" | "signInHref">) {
  return (
    <Playground
      {...page}
      run={runCapabilityAction}
      getRunCost={getRunCostAction}
      generationsAt="/studio/generations"
      make={make}
      quote={quote}
      jobs={JOBS}
    />
  );
}

const make: PlaygroundProps["make"] = (app, kind, request) => createGenerationAction(askedFor(app, kind, request));

const quote: PlaygroundProps["quote"] = async (app, kind, request) => {
  const priced = await quoteGenerationAction(askedFor(app, kind, request));
  return priced && "refused" in priced ? null : priced;
};
