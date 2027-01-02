"use client";

import { Button, DURATION, EASE_OUT_EXPO, Field, Input } from "@livepeer/ui";
import { Plus } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useRef, useState, type FormEvent } from "react";

import type { ApiKeySpending } from "@livepeer/api-client/types";

import { amountOf, useMoney, type Money, type MoneyShown } from "../shell/money";
import { AGENT_DAILY_LIMIT_HINT, AGENT_LIMIT_HINT } from "./skill";

/** An agent's limits as someone typed them, in what the instance shows. Empty is no limit. */
export interface TypedLimits {
  month: string;
  day: string;
  /** What they were typed in, so that an amount is never read as the other. */
  inCredits: boolean;
}

/** The form's fields, by the names they are sent under. */
export const typedLimits = (form: FormData): TypedLimits => ({ month: String(form.get("limit") ?? ""), day: String(form.get("daily_limit") ?? ""), inCredits: form.get("limit_unit") === "credits" });

/** A daily limit to start from: a fifth of the month's, or a dollar's worth when the month has none. */
export function usualDaily(month: string, { inCredits, creditsPerUsd }: Pick<MoneyShown, "inCredits" | "creditsPerUsd">): string {
  const fifth = (Number(month) > 0 ? Number(month) : inCredits ? 5 * creditsPerUsd : 5) / 5;
  return String(inCredits ? Math.max(1, Math.round(fifth)) : Math.max(0.01, Math.round(fifth * 100) / 100));
}

/**
 * The most an agent can spend, where someone lets one in and where they change it later. The month's is always asked.
 * The day's takes the place of the button that adds it, already filled in. They are plain fields, `limit`,
 * `daily_limit` and `limit_unit`, so the approval page can send them in a form.
 */
export function AgentLimitFields({ month, day = "", most = null, inCredits, creditsPerUsd }: { month: string; day?: string; /** The most it may be let spend in a month, in credits. */ most?: number | null } & Pick<MoneyShown, "inCredits" | "creditsPerUsd">) {
  const monthly = useRef<HTMLInputElement>(null);
  const [daily, setDaily] = useState(day === "" ? null : { start: day, added: false });
  const still = useReducedMotion();
  const unit = inCredits ? "credits" : "USD";
  const amount = { type: "number", inputMode: "decimal", min: inCredits ? "1" : "0.01", step: inCredits ? "1" : "0.01", className: "font-mono" } as const;
  return (
    <div className="flex flex-col gap-4">
      <input type="hidden" name="limit_unit" value={inCredits ? "credits" : "dollars"} />
      <Field label={`Most it can spend a month (${unit})`} hint={most === null ? AGENT_LIMIT_HINT : `At most ${amountOf(most, { inCredits, creditsPerUsd })} here.`}>
        <Input ref={monthly} name="limit" defaultValue={month} {...amount} {...(most === null ? {} : { max: typedOf(most, { inCredits, creditsPerUsd }) })} />
      </Field>
      {daily ? (
        <motion.div
          initial={daily.added ? { opacity: 0, height: still ? "auto" : 32 } : false}
          animate={{ opacity: 1, height: "auto" }}
          transition={{ duration: still ? 0.12 : DURATION.morph, ease: EASE_OUT_EXPO }}
          className="overflow-hidden"
        >
          <Field label={`Most it can spend a day (${unit})`} hint={AGENT_DAILY_LIMIT_HINT}>
            <Input name="daily_limit" defaultValue={daily.start} autoFocus={daily.added} onFocus={daily.added ? (event) => event.target.select() : undefined} {...amount} />
          </Field>
        </motion.div>
      ) : (
        <Button type="button" size="sm" variant="ghost" className="-ml-3 self-start" onClick={() => setDaily({ start: usualDaily(monthly.current?.value ?? "", { inCredits, creditsPerUsd }), added: true })}>
          <Plus aria-hidden />Add a daily limit
        </Button>
      )}
    </div>
  );
}

/** How much of its limits an agent has used, the month's first. Null when it has none. */
export function usedOf(of: ApiKeySpending, { figure, amount }: Pick<Money, "figure" | "amount">): string | null {
  const month = of.limit_credits === null ? null : `${figure(of.spent_credits)} of ${amount(of.limit_credits)} used this month`;
  if (of.daily_limit_credits === null) return month;
  return month ? `${month} · ${figure(of.spent_today_credits)} of ${figure(of.daily_limit_credits)} today` : `${figure(of.spent_today_credits)} of ${amount(of.daily_limit_credits)} used today`;
}

/** What a key has spent, a line for the month and one for the day where it has a daily limit. */
export function spentLines(of: ApiKeySpending, { figure, amount }: Pick<Money, "figure" | "amount">): string[] {
  const line = (spent: number, limit: number | null, when: string) => (limit === null ? `${amount(spent)} ${when}` : `${figure(spent)} of ${figure(limit)} ${when}`);
  return [line(of.spent_credits, of.limit_credits, "this month"), ...(of.daily_limit_credits === null ? [] : [line(of.spent_today_credits, of.daily_limit_credits, "today")])];
}

/** A limit as it goes in its field, in what the instance shows. */
export const typedOf = (credits: number | null, { inCredits, creditsPerUsd }: Pick<MoneyShown, "inCredits" | "creditsPerUsd">): string => (credits === null ? "" : inCredits ? String(credits) : (credits / creditsPerUsd).toFixed(2));

/** Changes the limits of an agent. `save` answers with it as it now is, or null when they couldn't be changed. */
export function LimitForm<Changed>({ limits, save, onSaved }: { limits: Pick<ApiKeySpending, "limit_credits" | "daily_limit_credits">; save: (typed: TypedLimits) => Promise<Changed | null>; onSaved: (changed: Changed) => void }) {
  const money = useMoney();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = typedLimits(new FormData(event.currentTarget));
    setBusy(true);
    setFailed(false);
    const changed = await save(form).catch(() => null);
    setBusy(false);
    if (changed) onSaved(changed);
    else setFailed(true);
  };
  return (
    <form onSubmit={(event) => void submit(event)} className="flex flex-col gap-4">
      <AgentLimitFields month={typedOf(limits.limit_credits, money)} day={typedOf(limits.daily_limit_credits, money)} inCredits={money.inCredits} creditsPerUsd={money.creditsPerUsd} />
      {failed ? <p role="alert" className="text-caption text-destructive">The limit wasn’t changed. Check the amount and try again.</p> : null}
      <Button type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : "Save"}</Button>
    </form>
  );
}
