"use client";

import type { CreditBalance, CreditPurchase, Money, Plan, PlanAndCredits } from "@livepeer/api-client";
import { topUpCredits } from "@livepeer/api-client/provider";
import { Badge, Button, Card, cn, FrameDots, PaymentReturn, RollingNumber, Section, Sheet, useOperationRefs } from "@livepeer/ui";
import { ArrowUpRight, Check } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { planLadder } from "../lib/plan-ladder";
import { useCredits } from "../shell/credits";
import { useMoney } from "../shell/money";
import type { Outcome } from "../workspace/shared";

export interface PlanSettingsProps {
  account: PlanAndCredits;
  balance: CreditBalance;
  buyPack: (packId: string, operationRef: string) => Promise<CreditBalance>;
  /** A top-up of the user's own amount; offered when the account has a top-up range. */
  buyCredits: (amount: Money, operationRef: string) => Promise<CreditBalance>;
  /** Paying by card on Stripe's page, which is how a balance is topped up where the account says `by_card`. */
  card: {
    start: (amount: Money, operationRef: string) => Promise<Outcome<{ url: string }>>;
    read: (id: string) => Promise<CreditPurchase | null>;
    /** The purchase someone has just come back from, as the page's address has it. */
    returned: string | null;
  };
  changePlan: (planId: string | null) => Promise<PlanAndCredits["plan"]>;
  /**
   * In a workspace where the reader isn't the owner: the workspace and its owner. The plan and balance are
   * shown, and nothing can be bought or changed.
   */
  readOnly?: { workspace: string; owner: string } | null;
}

const money = (amount: string, currency: string) => new Intl.NumberFormat("en", { style: "currency", currency, maximumFractionDigits: Number(amount) % 1 === 0 ? 0 : 2 }).format(Number(amount));
const symbol = (currency: string) => new Intl.NumberFormat("en", { style: "currency", currency }).formatToParts(0).find((part) => part.type === "currency")?.value ?? currency;

/** What a plan gives each period, with a bar against the largest plan so the difference in size reads at a glance. */
function Allowance({ allowance, scale }: { allowance: Plan["allowance"]; scale: number }) {
  const { amount, inCredits } = useMoney();
  return (
    <div className="mt-4">
      <p className="text-body font-medium">
        <span className="tabular-nums">{amount(allowance.credits)}</span> {inCredits ? "a" : "to spend a"} {allowance.period}
      </p>
      <div aria-hidden className="mt-2 h-1 overflow-hidden rounded-full bg-secondary">
        <div className="h-full rounded-full bg-brand-fill/70" style={{ width: `${Math.max(4, scale * 100)}%` }} />
      </div>
    </div>
  );
}

/** The balance as a bar: what is left, in brand green, with what was spent beneath. */
function BudgetMeter({ allowance }: { allowance: CreditBalance["allowance"] }) {
  const { inCredits, creditsPerUsd, figure } = useMoney();
  const said = (amount: string) => (inCredits ? figure(Math.round(Number(amount) * creditsPerUsd)) : money(amount, allowance.currency));
  const granted = Number(allowance.granted);
  const left = granted > 0 ? Math.min(1, Math.max(0, Number(allowance.available) / granted)) : 0;
  return (
    <div className="mt-3 max-w-[360px]">
      {granted > 0 ? (
        <div
          role="meter"
          aria-label="Budget remaining"
          aria-valuemin={0}
          aria-valuemax={granted}
          aria-valuenow={Number(allowance.available)}
          aria-valuetext={`${said(allowance.available)} of ${said(allowance.granted)} left`}
          className="h-1.5 overflow-hidden rounded-full bg-secondary"
        >
          <div className="h-full rounded-full bg-brand-fill transition-[width] duration-500 ease-out-expo" style={{ width: `${left * 100}%` }} />
        </div>
      ) : null}
      <p className="mt-2 font-mono text-[11px] text-subtle-foreground">{said(allowance.spent)} of {said(allowance.granted)} {inCredits ? "credits " : ""}spent</p>
    </div>
  );
}

/** What became of a purchase someone has just come back from Stripe's page after. */
function PurchaseReturn({ id, read }: { id: string; read: PlanSettingsProps["card"]["read"] }) {
  const { amount, inCredits } = useMoney();
  const [open, setOpen] = useState(true);
  const [credits, setCredits] = useState<number | null>(null);
  const look = useCallback(async (purchase: string) => {
    const found = await read(purchase);
    if (found) setCredits(found.credits);
    return found && { state: found.state, amount: amount(found.credits) };
  }, [amount, read]);
  // The balance everywhere on the page is the one the server read before the money was there.
  const close = () => (credits === null ? setOpen(false) : window.location.replace(window.location.pathname));
  return (
    <Sheet open={open} onOpenChange={(now) => !now && close()} title={inCredits ? "Add credits" : "Add money"}>
      <PaymentReturn
        id={id}
        read={look}
        close={close}
        words={{
          adding: { status: inCredits ? "Adding your credits" : "Adding your money", note: "This takes a few seconds." },
          added: { status: inCredits ? "Your credits were added" : "Your money was added", note: `You can use ${inCredits ? "them" : "it"} now.` },
          needsPerson: { status: "Paid, but not added yet", note: <>Please don&rsquo;t pay again. We have your payment and couldn&rsquo;t add it to your balance. Contact support and give them this: <span className="break-all font-mono text-[12px]">{id}</span></> },
          missing: { status: "That payment wasn\u2019t found", note: "Nothing was added to this account. If you were charged, contact support." },
        }}
      />
    </Sheet>
  );
}

export function PlanSettings({ account, balance: initialBalance, buyPack, buyCredits, card, changePlan, readOnly = null }: PlanSettingsProps) {
  const { credits, add } = useCredits();
  const { amount: worth, balance, creditsPerUsd, inCredits } = useMoney();
  const addMoney = inCredits ? "Add credits" : "Add money";
  const [plan, setPlan] = useState(account.plan);
  const [allowance, setAllowance] = useState(initialBalance.allowance);
  const [buying, setBuying] = useState(false);
  const [packId, setPackId] = useState(account.packs.find((pack) => pack.popular)?.id ?? account.packs[0]?.id ?? null);
  const [custom, setCustom] = useState(false);
  const [amount, setAmount] = useState("");
  const amountRef = useRef<HTMLInputElement | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const refs = useOperationRefs();
  const { features } = account.provider;
  const range = account.top_up;

  // What the chosen top-up costs and gives, for the preview and the button.
  const value = Number(amount);
  const inRange = range !== null && amount.trim() !== "" && Number.isFinite(value) && value >= Number(range.min.amount) && value <= Number(range.max.amount);
  const pack = custom ? null : account.packs.find((entry) => entry.id === packId) ?? null;
  const charge = custom ? (inRange && range ? money(value.toFixed(2), range.min.currency) : null) : pack ? money(pack.price.amount, pack.price.currency) : null;

  const byCard = account.by_card ?? null;
  // Someone who presses Back on Stripe's page can be shown this one as they left it.
  useEffect(() => {
    const shown = (event: PageTransitionEvent) => event.persisted && setBusy(null);
    window.addEventListener("pageshow", shown);
    return () => window.removeEventListener("pageshow", shown);
  }, []);

  /** Off to Stripe's page. Nothing is charged until they pay there. */
  const pay = async () => {
    const amount: Money | null = custom && range && inRange ? { amount: value.toFixed(2), currency: range.min.currency } : (pack?.price ?? null);
    if (!amount) return;
    setBusy("pack");
    setError(null);
    const what = `card ${amount.amount}`;
    const page = await card.start(amount, refs.of(what)).catch(() => ({ ok: false as const, error: "The payment page didn\u2019t open, and nothing was charged. Try again." }));
    if (page.ok) {
      // Another press after coming back is another purchase.
      refs.done(what);
      window.location.assign(page.data.url);
      return;
    }
    setBusy(null);
    setError(page.error);
  };

  useEffect(() => {
    if (custom) amountRef.current?.focus();
  }, [custom]);

  const purchase = async () => {
    if (custom ? !inRange || !range : !pack) return;
    setBusy("pack");
    setError(null);
    try {
      const what = custom ? `amount ${value.toFixed(2)}` : `pack ${packId}`;
      const next = custom && range ? await buyCredits({ amount: value.toFixed(2), currency: range.min.currency }, refs.of(what)) : await buyPack(packId as string, refs.of(what));
      refs.done(what);
      add(next.credits - credits);
      setAllowance(next.allowance);
      setBuying(false);
    } catch {
      setError("We couldn't confirm that purchase. Try the same one again. It won't be added twice.");
    } finally {
      setBusy(null);
    }
  };

  const choose = async (planId: string | null) => {
    setBusy(planId ?? "cancel");
    setError(null);
    try {
      setPlan(await changePlan(planId));
    } catch {
      setError("Your plan wasn't changed. Try again.");
    } finally {
      setBusy(null);
    }
  };

  return (
    <>
      <Card className="mb-8 flex flex-wrap items-center justify-between gap-4 p-5">
        <div className="min-w-[240px] flex-1">
          <p className="text-caption font-medium text-subtle-foreground">Balance</p>
          <p className="mt-1 text-display font-semibold tracking-[-0.02em]"><RollingNumber value={credits} format={balance} /></p>
          <BudgetMeter allowance={allowance} />
        </div>
        {readOnly ? (
          <p className="max-w-[260px] text-caption text-muted-foreground">
            This is {readOnly.workspace}'s balance. {readOnly.owner}, its owner, adds to it and chooses the plan.
          </p>
        ) : features.credit_packs && account.packs.length > 0 ? (
          <Button variant="primary" onClick={() => setBuying(true)}>{addMoney}</Button>
        ) : (
          <p className="max-w-[260px] text-caption text-muted-foreground">Whoever runs this service adds to your balance.</p>
        )}
      </Card>

      {error && !buying ? <p role="alert" className="mb-4 text-body text-destructive">{error}</p> : null}

      {features.plans && account.plans.length > 0 ? (
        <section className="@container">
          <h2 className="mb-3 text-body font-semibold">Plan</h2>
          {/* Three across only when the section has room for each price on one line; otherwise stacked, never two and one. */}
          <div className="grid gap-3 @min-[600px]:grid-cols-3">
            {planLadder(account.plans).map(({ plan: entry, tier, tiers, scale, previous, additions }) => {
              const current = plan?.id === entry.id;
              return (
                <Card
                  key={entry.id}
                  className={cn("flex flex-col overflow-hidden p-2 [&>*:not(:first-child)]:mx-2 [&>*:last-child]:mb-2")}
                >
                  {/* More light for a larger plan, by its place in the row, so it suits whatever plans an owner sells. */}
                  <div aria-hidden className="relative mb-4 h-[84px] overflow-hidden rounded-tool bg-background">
                    <FrameDots lit={((tier - 1) / Math.max(1, tiers - 1)) * 1.4} strength={0.45 + 0.55 * (tier / tiers)} />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-lead font-semibold">{entry.name}</h3>
                    {current ? <Badge tone="live">{readOnly ? "Current plan" : "Your plan"}</Badge> : null}
                  </div>
                  <p className="mt-2 flex flex-wrap items-baseline gap-x-1.5 text-title font-semibold">
                    <span className="whitespace-nowrap tabular-nums">{money(entry.price.amount, entry.price.currency)}</span>
                    <span className="whitespace-nowrap text-body font-normal text-muted-foreground">/ {entry.interval}</span>
                  </p>
                  <p className="mt-1 text-caption text-muted-foreground">{entry.description}</p>
                  <Allowance allowance={entry.allowance} scale={scale} />
                  {previous ? <p className="mt-4 text-caption font-medium text-muted-foreground">Everything in {previous.name}, plus:</p> : null}
                  <ul className={cn("mb-4 flex flex-1 flex-col gap-2", previous ? "mt-2" : "mt-4")}>
                    {additions.map((feature) => (
                      <li key={feature} className="flex gap-2 text-caption text-foreground">
                        <Check className="mt-0.5 size-3.5 shrink-0 text-brand/75" aria-hidden />
                        {feature}
                      </li>
                    ))}
                  </ul>
                  {readOnly ? null : (
                    <Button variant={current ? "outline" : "secondary"} disabled={busy !== null} onClick={() => choose(current ? null : entry.id)}>
                      {busy === entry.id || (current && busy === "cancel") ? "Updating…" : current ? "Cancel plan" : plan ? "Switch" : "Choose"}
                    </Button>
                  )}
                </Card>
              );
            })}
          </div>
        </section>
      ) : account.by_card !== undefined ? null : (
        <Section title="Plan">
          <div className="px-4 py-4 text-body text-muted-foreground">
            {account.provider.name} doesn't offer plans. You pay for what you use from your balance.
          </div>
        </Section>
      )}

      <Sheet open={buying} onOpenChange={setBuying} title={addMoney} description={`A one-off top-up. ${inCredits ? "Credits don't" : "It doesn't"} expire.`}>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Amount">
          {account.packs.map((entry) => (
            <button
              key={entry.id}
              type="button"
              role="radio"
              aria-checked={!custom && packId === entry.id}
              onClick={() => {
                setCustom(false);
                setPackId(entry.id);
              }}
              className={cn(
                "relative rounded-media border px-4 py-3 text-left transition-[border-color,background-color,transform] duration-200 ease-out-expo active:scale-[0.98]",
                !custom && packId === entry.id ? "border-foreground bg-hover" : "border-hairline hover:bg-hover",
              )}
            >
              <span className="block text-lead font-semibold">{money(entry.price.amount, entry.price.currency)}</span>
              {/* In dollars, only said where it isn't what was paid. */}
              {!inCredits && worth(entry.credits) === worth(Number(entry.price.amount) * creditsPerUsd) ? null : <span className="block font-mono text-caption text-muted-foreground">{worth(entry.credits)}{inCredits ? "" : " to spend"}</span>}
              {entry.popular ? <Badge className="absolute right-2 top-2">Popular</Badge> : null}
            </button>
          ))}
          {range ? (
            <div className={cn("col-span-2 rounded-media border transition-[border-color,background-color] duration-200 ease-out-expo", custom ? "border-foreground bg-hover" : "border-hairline hover:bg-hover")}>
              <button type="button" role="radio" aria-checked={custom} onClick={() => setCustom(true)} className="flex w-full items-baseline justify-between gap-3 px-4 py-3 text-left">
                <span className="text-lead font-semibold">Other amount</span>
                <span className="font-mono text-caption text-muted-foreground">{money(range.min.amount, range.min.currency)} to {money(range.max.amount, range.max.currency)}</span>
              </button>
              {custom ? (
                <div className="flex items-center gap-3 px-4 pb-3">
                  <label className="flex h-11 min-w-0 flex-1 items-center gap-1 rounded-field border border-input bg-background px-3 transition-shadow focus-within:ring-1 focus-within:ring-ring">
                    <span className="text-lead text-muted-foreground">{symbol(range.min.currency)}</span>
                    <input
                      ref={amountRef}
                      inputMode="decimal"
                      autoComplete="off"
                      aria-label={`Amount in ${range.min.currency}`}
                      aria-describedby="top-up-credits"
                      placeholder={String(Number(range.min.amount) * 4)}
                      value={amount}
                      onChange={(event) => setAmount(event.target.value.replace(/[^0-9.]/g, "").replace(/^(\d*\.\d{0,2}).*$/, "$1"))}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" && inRange) void (byCard ? pay() : purchase());
                      }}
                      className="w-full min-w-0 bg-transparent text-lead font-semibold tabular-nums outline-none placeholder:font-normal placeholder:text-subtle-foreground"
                    />
                  </label>
                  <p id="top-up-credits" aria-live="polite" className={cn("w-[120px] shrink-0 text-right font-mono text-caption", inRange || amount.trim() === "" ? "text-muted-foreground" : "text-destructive")}>
                    {inRange
                      ? `${worth(topUpCredits(value, account.packs, range.credits_per_usd))}${inCredits ? "" : " to spend"}`
                      : amount.trim() === ""
                        ? "Enter an amount"
                        : value > Number(range.max.amount)
                          ? `Up to ${money(range.max.amount, range.max.currency)}`
                          : `At least ${money(range.min.amount, range.min.currency)}`}
                  </p>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        {error ? <p role="alert" className="mt-3 text-caption text-destructive">{error}</p> : null}
        <Button variant="primary" size="lg" className="mt-4 w-full" disabled={busy !== null || charge === null} onClick={byCard ? pay : purchase}>
          {byCard ? (busy === "pack" ? "Opening…" : <>Continue to payment<ArrowUpRight /></>) : busy === "pack" ? "Adding…" : charge ? `Add ${charge}` : addMoney}
        </Button>
        {byCard?.test ? <p className="mt-3 flex items-center justify-center gap-2 text-caption text-muted-foreground"><Badge>Test</Badge>No card is charged.</p> : byCard ? <p className="mt-3 text-center text-caption text-muted-foreground">You&rsquo;ll pay on Stripe&rsquo;s page and come straight back here.</p> : null}
      </Sheet>
      {card.returned ? <PurchaseReturn id={card.returned} read={card.read} /> : null}
    </>
  );
}
