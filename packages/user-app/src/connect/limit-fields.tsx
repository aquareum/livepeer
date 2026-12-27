"use client";

import { Button, DURATION, EASE_OUT_EXPO, Field, Input } from "@livepeer/ui";
import { Plus } from "lucide-react";
import { motion, useReducedMotion } from "motion/react";
import { useRef, useState } from "react";

import type { MoneyShown } from "../shell/money";
import { AGENT_DAILY_LIMIT_HINT, AGENT_LIMIT_HINT } from "./skill";

/** An agent's limits as someone typed them, in what the instance shows. Empty is no limit. */
export interface TypedLimits {
  month: string;
  day: string;
}

/** The form's fields, by the names they are sent under. */
export const typedLimits = (form: FormData): TypedLimits => ({ month: String(form.get("limit") ?? ""), day: String(form.get("daily_limit") ?? "") });

/** A daily limit to start from: a fifth of the month's, or a dollar's worth when the month has none. */
export function usualDaily(month: string, { ownerPays, creditsPerUsd }: Pick<MoneyShown, "ownerPays" | "creditsPerUsd">): string {
  const fifth = (Number(month) > 0 ? Number(month) : ownerPays ? 5 : 5 * creditsPerUsd) / 5;
  return String(ownerPays ? Math.max(0.01, Math.round(fifth * 100) / 100) : Math.max(1, Math.round(fifth)));
}

/**
 * The most an agent can spend, where someone lets one in and where they change it later. The month's is always asked.
 * The day's takes the place of the button that adds it, already filled in. Both are plain fields, `limit` and
 * `daily_limit`, so the approval page can send them in a form.
 */
export function AgentLimitFields({ month, day = "", ownerPays, creditsPerUsd }: { month: string; day?: string } & Pick<MoneyShown, "ownerPays" | "creditsPerUsd">) {
  const monthly = useRef<HTMLInputElement>(null);
  const [daily, setDaily] = useState(day === "" ? null : { start: day, added: false });
  const still = useReducedMotion();
  const unit = ownerPays ? "USD" : "credits";
  const amount = { type: "number", inputMode: "decimal", min: ownerPays ? "0.01" : "1", step: ownerPays ? "0.01" : "1", className: "font-mono" } as const;
  return (
    <div className="flex flex-col gap-4">
      <Field label={`Most it can spend a month (${unit})`} hint={AGENT_LIMIT_HINT}>
        <Input ref={monthly} name="limit" defaultValue={month} {...amount} />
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
        <Button type="button" size="sm" variant="ghost" className="-ml-3 self-start" onClick={() => setDaily({ start: usualDaily(monthly.current?.value ?? "", { ownerPays, creditsPerUsd }), added: true })}>
          <Plus aria-hidden />Add a daily limit
        </Button>
      )}
    </div>
  );
}
