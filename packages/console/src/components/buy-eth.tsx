"use client";

import { LEAST_BUY_USD, MOST_BUY_USD, buyerContact, type BuyerChecks, type BuyerContact, type EthQuote } from "@livepeer/api-client";
import { answered, AppleMark, Button, cn, Field, GoogleMark, Input } from "@livepeer/ui";
import { Lock } from "lucide-react";
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode } from "react";

import { CodeField } from "./code-field";

type Answer<T = object> = Promise<({ ok: true } & T) | { ok: false; error: string }>;

/** How ETH is bought here, from whoever sells it. */
export interface EthBuying {
  /** Null when the seller doesn't say. */
  quote: (usd: number) => Promise<EthQuote | null>;
  sendCode: (contact: BuyerContact, to: string) => Answer<{ check: string }>;
  checkCode: (check: string, code: string) => Answer;
  buy: (usd: number, checks: BuyerChecks) => Answer;
  /** Whether nothing is really bought, which is said beside the button. */
  sample: boolean;
}

const NO_ANSWER = "Your instance didn\u2019t answer. Try again.";
const failed = () => ({ ok: false as const, error: NO_ANSWER });
const money = (usd: number) => usd.toLocaleString("en-US", { style: "currency", currency: "USD" });

const never = () => () => {};
/** A phone with Android has Google Pay, and everything else Apple Pay, on itself or by a code for an iPhone. */
const useGooglePay = () => useSyncExternalStore(never, () => /android/i.test(navigator.userAgent), () => false);

/** The way to pay, as its maker writes it. */
function PayMark() {
  const google = useGooglePay();
  return <span className="inline-flex items-center gap-[3px]">{google ? <GoogleMark className="!size-4" /> : <AppleMark className="-mt-0.5" />}Pay</span>;
}
const usePayName = () => (useGooglePay() ? "Google Pay" : "Apple Pay");

/** What an amount costs, asked again whenever the amount changes. Undefined while it is being asked. */
function useQuote(quote: EthBuying["quote"], usd: number | null): EthQuote | null | undefined {
  const [told, setTold] = useState<{ usd: number; quote: EthQuote | null } | null>(null);
  useEffect(() => {
    if (usd === null) return;
    let left = false;
    // So that an amount being typed is asked about once.
    const timer = setTimeout(async () => {
      const answer = await quote(usd).catch(() => null);
      if (!left) setTold({ usd, quote: answer });
    }, 200);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [quote, usd]);
  return told && told.usd === usd ? told.quote : undefined;
}

/** What someone pays, before they start. `usd` is null while there is no amount. */
function Receipt({ buying, usd }: { buying: EthBuying; usd: number | null }) {
  const quote = useQuote(buying.quote, usd);
  const line = (label: string, amount: number | undefined, strong = false) => (
    <div className={cn("flex justify-between gap-4 py-1.5", strong && "font-medium")}>
      <dt className={strong ? undefined : "text-muted-foreground"}>{label}</dt>
      <dd className={cn("tabular-nums transition-opacity duration-200", amount === undefined && "opacity-30")}>{amount === undefined ? "$\u2007.\u2007\u2007" : money(amount)}</dd>
    </div>
  );
  if (usd !== null && quote === null) return <p role="status" className="mt-4 rounded-2xl border border-hairline px-4 py-3 text-left text-[13px] leading-5 text-muted-foreground">The price isn&rsquo;t there just now. You see it before you pay.</p>;
  return (
    <dl className="mt-4 rounded-2xl border border-hairline px-4 py-1.5 text-left text-[13px] leading-5" aria-busy={quote === undefined}>
      {line("ETH for your wallet", usd ?? undefined)}
      {line("Coinbase\u2019s fee and markup", quote?.adds_usd)}
      {line("You pay", quote?.total_usd, true)}
    </dl>
  );
}

/** The two ways to add ETH, once there is an amount: buy it here, or send some. */
export function WaysToAdd({ buying, usd, canSend, busy, size, buy, send }: { buying: EthBuying; /** What would be bought. Null while there is no amount. */ usd: number | null; canSend: boolean; busy: boolean; size: "md" | "lg"; buy: () => void; send: () => void }) {
  const name = usePayName();
  const sold = usd !== null && usd >= LEAST_BUY_USD && usd <= MOST_BUY_USD;
  return (
    <>
      {usd === null || sold ? <Receipt buying={buying} usd={usd} /> : <p role="status" className="mt-4 text-balance text-[13px] leading-5 text-muted-foreground">{usd < LEAST_BUY_USD ? `The least you can buy here is $${LEAST_BUY_USD}.` : `You can buy up to $${MOST_BUY_USD} at once here. To add more, send ETH you have.`}</p>}
      <Button size={size} variant="primary" className="mt-4 w-full gap-1.5" aria-label={`Buy with ${name}`} disabled={busy || !sold} onClick={buy}>Buy with <PayMark /></Button>
      <Button size={size} variant="ghost" className="mt-1.5 w-full" disabled={busy || !canSend} onClick={send}>I already have ETH</Button>
      <p className="mt-2 text-balance text-center text-[13px] leading-5 text-muted-foreground">Buying needs a US phone number, and isn&rsquo;t available in New York yet.</p>
    </>
  );
}

/** A contact as it is read back: a phone number in its usual shape, however it was typed. */
const reads = (contact: BuyerContact, typed: string) => (contact === "phone" ? (buyerContact("phone", typed) ?? typed).replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") : typed.trim());

const CODE_SENT = { email: "Check your email", phone: "Check your texts" } as const;
const LEGAL = [
  ["Guest Checkout Terms", "https://www.coinbase.com/legal/guest-checkout/us"],
  ["User Agreement", "https://www.coinbase.com/legal/user_agreement"],
  ["Privacy Policy", "https://www.coinbase.com/legal/privacy"],
] as const;
const Legal = ({ at }: { at: 0 | 1 | 2 }) => <a href={LEGAL[at][1]} target="_blank" rel="noopener" className="underline decoration-foreground/25 underline-offset-2 hover:text-foreground">{LEGAL[at][0]}</a>;

function Title({ children, about }: { children: ReactNode; about: ReactNode }) {
  return (
    <>
      <h2 tabIndex={-1} className="text-balance text-[17px] font-semibold leading-6 tracking-[-0.014em] outline-none">{children}</h2>
      <p className="mt-1 text-balance text-muted-foreground">{about}</p>
    </>
  );
}

type Step = "who" | BuyerContact | "pay";

/** Buying ETH without leaving the page: who is buying, a code to each of their addresses, and paying. */
export function BuyEth({ buying, usd, bought, sendInstead }: { buying: EthBuying; usd: number; bought: () => void; sendInstead: () => void }) {
  const name = usePayName();
  const [step, setStep] = useState<Step>("who");
  const [to, setTo] = useState<Record<BuyerContact, string>>({ email: "", phone: "" });
  const [checks, setChecks] = useState<BuyerChecks>({ email: "", phone: "" });
  const [code, setCode] = useState("");
  const [again, setAgain] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const price = useQuote(buying.quote, step === "pay" ? usd : null);
  const here = useRef<HTMLDivElement>(null);
  /** Read out from its heading, unless there is a field to type in. */
  useEffect(() => {
    if (step === "pay") here.current?.querySelector("h2")?.focus({ preventScroll: true });
  }, [step]);

  /** Does one thing at a time, and says why when it doesn't go through. */
  const doing = async <T extends object>(ask: () => Answer<T>): Promise<({ ok: true } & T) | null> => {
    setBusy(true);
    setError(null);
    const answer = await answered(ask()).catch(failed);
    setBusy(false);
    if (answer.ok) return answer;
    setError(answer.error);
    return null;
  };
  const send = async (contact: BuyerContact) => {
    const sent = await doing(() => buying.sendCode(contact, to[contact]));
    if (!sent) return false;
    setChecks((before) => ({ ...before, [contact]: sent.check }));
    setCode("");
    setStep(contact);
    return true;
  };
  const start = (event: FormEvent) => {
    event.preventDefault();
    if (!buyerContact("email", to.email)) return setError("That doesn\u2019t look like an email address.");
    if (!buyerContact("phone", to.phone)) return setError("That doesn\u2019t look like a US phone number.");
    void send("email");
  };
  const check = async (contact: BuyerContact, typed: string) => {
    if (!(await doing(() => buying.checkCode(checks[contact], typed)))) return setCode("");
    setAgain(false);
    if (contact === "phone") setStep("pay");
    // Without this the code that was right would stay, when the next one can't be sent.
    else if (!(await send("phone"))) setCode("");
  };
  const pay = async () => {
    if (await doing(() => buying.buy(usd, checks))) bought();
  };
  const wrong = error ? <p role="alert" className="mt-3 text-balance text-destructive">{error}</p> : null;

  return (
    <div ref={here} className="text-center text-[13px] leading-5">
      {step === "who" ? (
        <form noValidate onSubmit={start}>
          <Title about="Coinbase sells the ETH. It sends a code to each of these, to check it&rsquo;s you.">Who&rsquo;s buying?</Title>
          <div className="mt-5 space-y-3 text-left">
            <Field label="Email"><Input type="email" autoComplete="email" autoFocus value={to.email} onChange={(event) => setTo({ ...to, email: event.target.value })} placeholder="you@example.com" className="h-12 text-[16px]" /></Field>
            <Field label="US cell phone"><Input type="tel" autoComplete="tel-national" value={to.phone} onChange={(event) => setTo({ ...to, phone: event.target.value })} placeholder="(415) 555-0132" className="h-12 text-[16px]" /></Field>
          </div>
          {wrong}
          <Button type="submit" size="lg" variant="primary" className="mt-4 w-full" disabled={busy || !to.email.trim() || !to.phone.trim()}>{busy ? "Sending the code" : "Continue"}</Button>
          <Button variant="ghost" className="mt-1.5 w-full" disabled={busy} onClick={sendInstead}>Send ETH instead</Button>
          <p className="mt-2 text-balance text-[12px] leading-[18px] text-muted-foreground">By continuing you agree to Coinbase&rsquo;s <Legal at={0} />, <Legal at={1} /> and <Legal at={2} />.</p>
        </form>
      ) : step === "pay" ? (
        <>
          <h2 tabIndex={-1} className="text-[40px] font-semibold leading-[48px] tabular-nums tracking-[-0.035em] outline-none">{price ? money(price.total_usd) : <span className="opacity-30">$&#8199;&#8199;.&#8199;&#8199;</span>}</h2>
          <p className="mt-1 min-h-5 text-muted-foreground">{price ? `${money(usd)} of ETH, and ${money(price.adds_usd)} to Coinbase` : price === null ? "The price isn\u2019t there just now. Try again in a minute." : null}</p>
          <Button size="lg" variant="primary" className="mt-5 w-full gap-1.5" aria-label={`Pay with ${name}`} disabled={busy || !price} onClick={() => void pay()}>{busy ? "Paying" : <>Pay with <PayMark /></>}</Button>
          {wrong}
          <p className="mt-4 flex items-center justify-center gap-1.5 text-[12px] text-muted-foreground"><Lock aria-hidden className="size-3" /><span>Sold by <span className="font-medium text-foreground/80">Coinbase</span>, sent to your wallet</span></p>
          {buying.sample ? <p className="mt-1 text-[12px] text-muted-foreground">Sample data: nothing is charged.</p> : null}
        </>
      ) : (
        <>
          <Title about={<>Coinbase sent a code to <span className="font-medium text-foreground">{reads(step, to[step])}</span>.</>}>{CODE_SENT[step]}</Title>
          <div className="mt-5"><CodeField key={step} label={`Code from your ${step === "email" ? "email" : "texts"}`} value={code} disabled={busy} onChange={(typed) => { setCode(typed); setError(null); }} onFull={(typed) => void check(step, typed)} /></div>
          {wrong}
          <div className="mt-3 flex justify-center gap-1">
            <Button variant="ghost" disabled={busy || again} onClick={async () => { if (await send(step)) setAgain(true); }}>{again ? "Sent again" : "Send it again"}</Button>
            <Button variant="ghost" disabled={busy} onClick={() => { setError(null); setCode(""); setAgain(false); setStep("who"); }}>Change it</Button>
          </div>
          {buying.sample ? <p className="mt-1 text-[12px] text-muted-foreground">Sample data: no code is sent. Any six digits work.</p> : null}
        </>
      )}
    </div>
  );
}
