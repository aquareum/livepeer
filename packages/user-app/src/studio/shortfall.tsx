"use client";

import { seesBalance } from "@livepeer/api-client/workspaces";

import { useAccount } from "../shell/account";
import { useCredits } from "../shell/credits";
import { useLink } from "../shell/link";
import { useMoney } from "../shell/money";
import { shortfallWords } from "./mediums";

/** Why something can't be paid for, and where to put it right. A member of a workspace isn't shown its balance and can't add to it, so they are told who can. */
export function Shortfall({ cost, limitLeft }: { cost: number; /** What they may still spend this month, where they have a limit. */ limitLeft?: number | undefined }) {
  const Link = useLink();
  const account = useAccount();
  const { credits } = useCredits();
  const money = useMoney();
  if (limitLeft !== undefined && cost > limitLeft) return limitLeft > 0 ? <>You have {money.balance(limitLeft)} left of your monthly limit. Ask an owner or admin to raise it.</> : <>You’ve reached your monthly limit. Ask an owner or admin to raise it.</>;
  if (account && !seesBalance(account)) return <>{account.name} doesn’t have enough left for this. Ask its owner to add more.</>;
  return (
    <>
      {shortfallWords(credits, cost, money)}{" "}
      <Link href="/studio/settings/plan" className="font-medium text-foreground underline underline-offset-2">{money.ownerPays ? "Budget" : "Plan and credits"}</Link>
    </>
  );
}
