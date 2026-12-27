"use client";

import { RollingNumber } from "@livepeer/ui";
import { Coins } from "lucide-react";

import { useMoney } from "../shell/money";

/** What a press costs, on the button that is pressed. */
export function Price({ credits, approximate }: { credits: number; approximate?: boolean | undefined }) {
  const money = useMoney();
  return (
    <span className="inline-flex items-center gap-1 font-normal opacity-70">
      {money.ownerPays ? null : <Coins className="size-4" aria-hidden />}
      {approximate ? <span>about</span> : null}
      <RollingNumber value={credits} format={money.figure} />
      {money.ownerPays ? null : <span className="sr-only">credits</span>}
    </span>
  );
}
