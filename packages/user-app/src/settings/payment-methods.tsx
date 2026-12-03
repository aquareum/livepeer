"use client";

import type { PaymentMethod } from "@livepeer/api-client";
import { Badge, Button, Row, Section } from "@livepeer/ui";
import { CreditCard } from "lucide-react";
import { useEffect, useState } from "react";

export interface PaymentMethodsSettingsProps {
  methods: PaymentMethod[];
  /** The provider's page for adding a card; the page goes there and comes back with `card`. */
  add: () => Promise<{ url: string }>;
  setDefault: (id: string) => Promise<PaymentMethod[]>;
  remove: (id: string) => Promise<PaymentMethod[]>;
  /** How the person came back from adding a card, when they did. */
  card?: "success" | "cancelled" | null;
}

const RETURNED: Record<"success" | "cancelled", string> = {
  success: "Card added.",
  cancelled: "No card was added.",
};

const capitalised = (word: string) => `${word[0]?.toUpperCase() ?? ""}${word.slice(1)}`;
/** "Visa ending 4242" for a card, the wallet's name for one without a number (Link), else a plain name. */
const label = (method: PaymentMethod) =>
  method.brand ? (method.last4 ? `${capitalised(method.brand)} ending ${method.last4}` : capitalised(method.brand)) : "Payment method";
const expiry = (method: PaymentMethod) =>
  method.exp_month && method.exp_year ? `Expires ${String(method.exp_month).padStart(2, "0")}/${String(method.exp_year).slice(-2)}` : undefined;

/**
 * The cards the person pays with, kept by the payment provider. A card is added on the provider's own page and
 * nothing is charged; buying credit still pays on its checkout.
 */
export function PaymentMethodsSettings({ methods: initial, add, setDefault, remove, card = null }: PaymentMethodsSettingsProps) {
  const [methods, setMethods] = useState(initial);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Back from the provider's page: the query has done its job, so a reload doesn't say it again.
  useEffect(() => {
    if (card) window.history.replaceState(null, "", window.location.pathname);
  }, [card]);

  const act = async (key: string, work: () => Promise<PaymentMethod[]>, failed: string) => {
    setBusy(key);
    setError(null);
    try {
      setMethods(await work());
    } catch {
      setError(failed);
    } finally {
      setBusy(null);
    }
  };

  const adding = async () => {
    setBusy("add");
    setError(null);
    try {
      window.location.assign((await add()).url);
    } catch {
      setError("We couldn't open the page for adding a card. Try again.");
      setBusy(null);
    }
  };

  return (
    <Section title="Payment methods" description="Cards kept for you by the payment provider. Adding one charges nothing.">
      {card ? <p role="status" className="px-4 py-3 text-caption text-muted-foreground">{RETURNED[card]}</p> : null}
      {methods.length === 0 ? <p className="px-4 py-4 text-body text-muted-foreground">No card on file.</p> : null}
      {methods.map((method) => (
        <Row
          key={method.id}
          label={
            <span className="flex items-center gap-2">
              <CreditCard className="size-4 text-subtle-foreground" aria-hidden />
              {label(method)}
              {method.is_default ? <Badge>Default</Badge> : null}
            </span>
          }
          hint={expiry(method)}
        >
          <div className="flex gap-2">
            {method.is_default ? null : (
              <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => act(`default:${method.id}`, () => setDefault(method.id), "That card wasn't made the default. Try again.")}>
                {busy === `default:${method.id}` ? "Saving…" : "Make default"}
              </Button>
            )}
            <Button variant="outline" size="sm" disabled={busy !== null} onClick={() => act(`remove:${method.id}`, () => remove(method.id), "That card wasn't removed. Try again.")}>
              {busy === `remove:${method.id}` ? "Removing…" : "Remove"}
            </Button>
          </div>
        </Row>
      ))}
      <div className="flex items-center justify-between gap-4 px-4 py-3">
        {error ? <p role="alert" className="text-caption text-destructive">{error}</p> : <span />}
        <Button variant="secondary" disabled={busy !== null} onClick={adding}>
          {busy === "add" ? "Opening…" : "Add a card"}
        </Button>
      </div>
    </Section>
  );
}
