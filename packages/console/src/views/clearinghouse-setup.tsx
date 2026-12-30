"use client";

import type { ClearinghouseSetup } from "@livepeer/api-client";
import { Button, cn, GrowingSurface, PillChoice, RollingNumber, StatusPill, SurfacePart, Travels, useCopied, type StatusPillProps } from "@livepeer/ui";
import { ArrowLeft, ArrowUpRight, Check, Copy } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

import { CardMark } from "../components/card-mark";
import { CarriesAcross, PAYMENTS_MARK, PAYMENTS_SURFACE } from "../components/carries-across";
import { EthMark } from "../components/eth-mark";
import { MoneyArrives } from "../components/money-arrives";
import { ConsolePage } from "../components/parts";
import { CARD_NOTE, openPayTab, PAY_WORDS, PayActions, type PayTab } from "../components/pay-tab";
import { QrCode } from "../components/qr-code";

const LIMITS = [25, 50, 100, 250];

/** The steps as a person counts them. The first is theirs; the rest is what the wallet says. */
const COUNTED = { amount: 1, eth: 2, starting: 3, ready: 3 } as const;
type StepName = keyof typeof COUNTED;

function Mark({ small = false }: { small?: boolean }) {
  return <Travels name="mark" resizes className={cn("mx-auto", small ? "size-[72px]" : "size-28")}><div style={PAYMENTS_MARK} className="size-full"><EthMark className="size-full" /></div></Travels>;
}

/** The way back, and how far along this is. */
function Top({ step, back }: { /** Left out where there are no steps to count. */ step?: StepName; back: string | (() => void) }) {
  const at = step && COUNTED[step];
  const arrow = <ArrowLeft aria-hidden />;
  return (
    <div className="-mx-2.5 grid h-9 grid-cols-[36px_1fr_36px] items-center">
      {typeof back === "string" ? <Button size="icon-sm" variant="ghost" asChild><a href={back} aria-label="Back to Funding">{arrow}</a></Button> : <Button size="icon-sm" variant="ghost" aria-label="Back" onClick={back}>{arrow}</Button>}
      {at ? (
        <div role="img" aria-label={`Step ${at} of 3`} className="flex justify-center gap-[5px]">
          {[1, 2, 3].map((n) => <span key={n} className={cn("h-[3px] w-[18px] rounded-full", n <= at ? "bg-foreground" : "bg-foreground/10")} />)}
        </div>
      ) : null}
    </div>
  );
}

function Heading({ children, about }: { children: ReactNode; about?: ReactNode }) {
  return (
    <SurfacePart>
      <h2 tabIndex={-1} className="text-balance text-[18px] font-semibold leading-[26px] tracking-[-0.014em] outline-none">{children}</h2>
      {about ? <p className="mt-1 text-balance text-muted-foreground">{about}</p> : null}
    </SurfacePart>
  );
}

/** What is being waited for. It is one thing on the surface the whole way through, and only its words change. */
function Status({ first = false, ...props }: StatusPillProps & { /** On the step where it is first seen, it arrives like everything else. */ first?: boolean }) {
  const pill = <StatusPill {...props} />;
  return <Travels name="status" className="mt-5 flex justify-center">{first ? <SurfacePart>{pill}</SurfacePart> : pill}</Travels>;
}

/** A long address over two even lines, which is easier to check against another. Selected by hand, it is still one word. */
function Halves({ children }: { children: string }) {
  const middle = Math.ceil(children.length / 2);
  return <><span className="inline-block">{children.slice(0, middle)}</span><span className="inline-block">{children.slice(middle)}</span></>;
}

/** Words to copy exactly, with the button that does. */
function Exactly({ value, what, copied, copy, quiet = false }: { value: string; what: string; copied: boolean; copy: () => void; /** For something that isn't the one thing to do here. */ quiet?: boolean }) {
  return (
    <div className={cn("mt-[18px] flex gap-2 rounded-2xl border border-hairline bg-muted text-left", quiet ? "items-center py-2 pl-4 pr-2" : "flex-col p-2 pt-3 sm:flex-row sm:items-center sm:py-2 sm:pl-4")}>
      <code className={cn("min-w-0 flex-1 font-mono leading-5", quiet ? "break-all text-[13px]" : "break-words px-2 text-[12px] sm:px-0 sm:text-[13px]")}>{quiet ? <Halves>{value}</Halves> : value}</code>
      <Button size="sm" variant={quiet ? "outline" : "primary"} className={quiet ? "bg-card" : undefined} aria-label={`Copy the ${what}`} onClick={copy}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button>
    </div>
  );
}

function Command({ command }: { command: string }) {
  return <SurfacePart><Exactly value={command} what="command" {...useCopied(command)} /></SurfacePart>;
}

function SendEth({ setup, opened }: { setup: ClearinghouseSetup; /** They pay by card instead, in the tab their press opened. */ opened: () => void }) {
  const { address, limit_usd: limit } = setup;
  const { copied, copy } = useCopied(address);
  const more = setup.arrived_eth !== null;
  if (setup.send_eth === null) {
    return (
      <>
        <Mark small />
        <Heading about="Arbitrum One isn’t answering just now. Any ETH you’ve sent is safe.">Checking your wallet</Heading>
        <Status first>Trying again</Status>
      </>
    );
  }
  return (
    <>
      <Heading about={more ? `${setup.arrived_eth} ETH arrived, and is safe in your wallet.` : undefined}>{more ? "Send a little more ETH" : "Send ETH to your wallet"}</Heading>
      <SurfacePart className="mt-3.5 flex justify-center">
        <QrCode value={address} label="Copy the wallet’s address" onPress={copy}>
          <Travels name="mark" resizes className="size-full"><EthMark className="size-full" on="white" /></Travels>
        </QrCode>
      </SurfacePart>
      <SurfacePart>
        <p className="mt-3.5 flex flex-wrap items-baseline justify-center gap-x-2"><span className="text-[32px] font-semibold leading-10 tabular-nums tracking-[-0.03em]">{setup.send_eth} ETH{more ? " more" : ""}</span> {setup.send_usd === null ? null : <span className="text-[15px] text-muted-foreground">about ${setup.send_usd}</span>}</p>
        {more ? null : <p className="mt-1 text-balance text-muted-foreground"><span className="font-medium text-foreground">${limit} for jobs.</span> {setup.reserve_usd ? `About $${setup.reserve_usd} is a reserve you can take back.` : "The rest is a reserve you can take back."}</p>}
      </SurfacePart>
      <SurfacePart>
        <Exactly value={address} what="address" copied={copied} copy={copy} quiet />
        <p className="mt-3 text-balance text-[13px] text-muted-foreground"><span className="font-medium text-foreground">Send it on Arbitrum One.</span> Any wallet can, multisig and hardware ones too. Anyone who gets into your server could take all of it, reserve included.</p>
      </SurfacePart>
      <Status first>{more ? "Waiting for the rest" : "Waiting for your ETH"}</Status>
      {setup.card_url ? <SurfacePart><Button variant="ghost" className="mt-3" asChild><a href={setup.card_url} target="_blank" rel="noopener" onClick={opened}>Pay by card instead<ArrowUpRight /></a></Button></SurfacePart> : null}
    </>
  );
}

/** It is being bought by card, in another tab. */
function PayByCard({ tab, url, sendInstead }: { tab: PayTab; url: string; sendInstead: () => void }) {
  return (
    <>
      <Travels name="mark" resizes className="mx-auto size-28"><CardMark className="size-full" /></Travels>
      <Heading about={PAY_WORDS[tab].about}>{PAY_WORDS[tab].title}</Heading>
      <Status first>Waiting for your ETH</Status>
      <SurfacePart className="mt-[18px]"><PayActions tab={tab} url={url} sendInstead={sendInstead} /></SurfacePart>
    </>
  );
}

/** How often the page asks what the wallet has. */
const ASK_MS = 2000;
/** How long starting payments takes when all is well, with room to spare. After it, the page says where to look. */
const LONG_MS = 90_000;

/** What the page follows: where setup has got to, and the price of ETH, which says what an amount takes to start. */
export interface ClearinghouseProgress {
  /** Null while no amount has been chosen. */
  setup: ClearinghouseSetup | null;
  /** Dollars for one ETH, or null when it couldn't be read. */
  eth_usd: number | null;
}

export interface ClearinghouseSetupViewProps {
  setup: ClearinghouseSetup | null;
  /** Asks again. One that fails is just asked again. */
  read: () => Promise<ClearinghouseProgress>;
  /** Keeps the amount, and answers with what to send for it. */
  choose: (limitUsd: number) => Promise<{ ok: true; setup: ClearinghouseSetup } | { ok: false; error: string }>;
  /** Whether the ETH can be bought by card. */
  byCard: boolean;
  /** Goes on to Funding, once jobs can be paid for and that has been seen. */
  finished: () => void;
  /** What has to be in the wallet besides what jobs may spend, in ETH: the reserve, and the network's fees. */
  reserveEth: number;
  feesEth: number;
  /** Where Back goes: the Funding page. */
  back: string;
}

/** Until `./livepeer` has made the wallet there is nothing to send ETH to, and that is done on the server. */
export function MakeWalletView({ back }: Pick<ClearinghouseSetupViewProps, "back">) {
  return (
    <ConsolePage title="Set up payments">
      <CarriesAcross />
      <div className="pt-2 text-[14px] leading-5 md:pt-6">
        <GrowingSurface step="command" style={PAYMENTS_SURFACE}>
          <div className="px-6 pb-6 pt-3.5 text-center">
            <Top back={back} />
            <Mark small />
            <Heading about="Run it in your Livepeer folder. It makes the wallet that pays for jobs, starts the network, and gives this instance its own sign-in in place of the test one.">Run one command on your server</Heading>
            <Command command="./livepeer clearinghouse" />
            <SurfacePart><p className="mt-3 text-balance text-[13px] text-muted-foreground">It ends with a link that brings you back here, with your own figures in place of the samples.</p></SurfacePart>
          </div>
        </GrowingSurface>
      </div>
    </ConsolePage>
  );
}

/**
 * Setting up payments: choose an amount, send the ETH for it, and see it arrive. The wallet was made when the instance was
 * installed and its ETH is set aside on the server, so nothing here asks for a key or a password.
 */
export function ClearinghouseSetupView({ setup: initial, read, choose, byCard, finished, reserveEth, feesEth, back }: ClearinghouseSetupViewProps) {
  const [{ setup, eth_usd }, setProgress] = useState<Omit<ClearinghouseProgress, "eth_usd"> & { eth_usd?: number | null }>({ setup: initial });
  const [chosen, setChosen] = useState(initial?.limit_usd ?? 50);
  /** Going back to the amount, while nothing has arrived for the one before. */
  const [again, setAgain] = useState(false);
  /** The tab it is being paid for in. Null for someone who sends ETH, and for one who comes back to this page. */
  const [tab, setTab] = useState<PayTab | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [long, setLong] = useState(false);
  const [counted, setCounted] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  const isCounted = useCallback(() => setCounted(true), []);
  /** Which choice an answer is for, so that one asked for before the amount changed isn't shown after. */
  const choice = useRef(0);
  const limit = setup?.limit_usd ?? chosen;
  const step: StepName = again || !setup ? "amount" : setup.step;
  const ready = step === "ready";
  /** Set while they are paying by card, which has the same place among the steps as sending. */
  const paying = step === "eth" && tab && setup?.card_url && setup.arrived_eth === null ? { tab, url: setup.card_url } : null;
  const shown = paying ? "card" : step;
  useEffect(() => {
    if (ready) return;
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const ask = async () => {
      const asked = choice.current;
      const now = await read().catch(() => null);
      if (left) return;
      if (now && asked === choice.current) setProgress((before) => ({ setup: now.setup, eth_usd: now.eth_usd ?? before.eth_usd ?? null }));
      timer = setTimeout(() => void ask(), ASK_MS);
    };
    void ask();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [read, ready]);
  useEffect(() => {
    if (step !== "starting") return;
    const timer = setTimeout(() => setLong(true), LONG_MS);
    return () => clearTimeout(timer);
  }, [step]);

  // Each step is read from its heading, whoever moved it on. The one that is leaving is still there, before the new one.
  const before = useRef<string>(shown);
  useEffect(() => {
    if (before.current === shown) return;
    before.current = shown;
    [...(surface.current?.querySelectorAll<HTMLElement>("h2") ?? [])].at(-1)?.focus({ preventScroll: true });
  }, [shown]);

  const pick = async (way: "card" | "eth") => {
    const opening = way === "card" ? openPayTab() : null;
    setSaving(true);
    setError(null);
    choice.current += 1;
    const result = await choose(chosen).catch(() => ({ ok: false as const, error: "Your instance didn\u2019t answer. Try again." }));
    choice.current += 1;
    setSaving(false);
    if (!result.ok) {
      opening?.close();
      setError(result.error);
      return;
    }
    const { card_url: url } = result.setup;
    setTab(opening && url ? opening.go(url) : null);
    if (!url) opening?.close();
    setProgress((now) => ({ ...now, setup: result.setup }));
    setAgain(false);
  };

  const content = () => {
    switch (step) {
      case "amount":
        return (
          <>
            <Top step={step} back={again ? () => setAgain(false) : back} />
            <Mark />
            <Heading>How much for jobs?</Heading>
            <SurfacePart><p className="text-[60px] font-semibold leading-[68px] tracking-[-0.045em]"><RollingNumber value={chosen} format={(value) => `$${value}`} /></p></SurfacePart>
            <SurfacePart><PillChoice legend="How much jobs may spend" options={LIMITS.map((amount) => ({ value: amount, label: `$${amount}` }))} value={chosen} onValueChange={setChosen} className="mt-3.5" /></SurfacePart>
            <SurfacePart>
              {/* Empty until the price has been asked for, so the words don't change under the reader. */}
              <p className="mt-3.5 min-h-5 text-balance text-muted-foreground">
                {eth_usd === undefined ? null : eth_usd ? <><span className="font-medium text-foreground">About ${Math.round(chosen + (reserveEth + feesEth) * eth_usd)} to start.</span> The rest is a reserve you can take back.</> : <><span className="font-medium text-foreground">${chosen} and {reserveEth} ETH to start.</span> The ETH is a reserve you can take back.</>}
              </p>
            </SurfacePart>
            <SurfacePart>
              <Button size="lg" variant="primary" className="mt-[18px] w-full" disabled={saving} onClick={() => void pick(byCard ? "card" : "eth")}>{byCard ? <>Pay by card<ArrowUpRight /></> : "Continue"}</Button>
              {byCard ? (
                <>
                  <Button size="lg" variant="ghost" className="mt-1.5 w-full" disabled={saving} onClick={() => void pick("eth")}>I already have ETH</Button>
                  <p className="mt-2 text-balance text-[13px] text-muted-foreground">{CARD_NOTE}</p>
                </>
              ) : null}
              {error ? <p role="alert" className="mt-3 text-balance text-[13px] text-destructive">{error}</p> : null}
            </SurfacePart>
          </>
        );
      case "eth":
        return (
          <>
            <Top step={step} back={setup?.arrived_eth ? back : () => setAgain(true)} />
            {!setup ? null : paying ? <PayByCard {...paying} sendInstead={() => setTab(null)} /> : <SendEth setup={setup} opened={() => setTab("opened")} />}
          </>
        );
      case "starting":
        return (
          <>
            <Top step={step} back={back} />
            <Mark />
            <Heading about={long ? <>This is taking longer than it should. Your ETH is safe. Run <code className="font-mono text-foreground">./livepeer doctor</code> on your server to see why.</> : "Payments start in a few seconds."}>Your ETH arrived</Heading>
            <Status>Starting payments</Status>
          </>
        );
      case "ready":
        return (
          <>
            <MoneyArrives amount={limit} mark={<EthMark className="size-full" />} onCounted={isCounted} />
            <h2 tabIndex={-1} className="sr-only">Payments are set up</h2>
            <Status tone={counted ? "done" : "waiting"}>{counted ? "Payments are set up" : "Starting payments"}</Status>
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: counted ? 1 : 0 }} transition={{ duration: 0.3 }}><Button size="lg" variant="primary" className="mt-[18px] w-full" onClick={finished}>Done</Button></motion.div>
          </>
        );
    }
  };

  return (
    <ConsolePage title="Set up payments">
      <CarriesAcross />
      <div ref={surface} className="pt-2 text-[14px] leading-5 md:pt-6">
        <GrowingSurface step={shown} style={PAYMENTS_SURFACE}>
          <div className={cn("px-6 pb-6 text-center", step !== "ready" && "pt-3.5")}>{content()}</div>
        </GrowingSurface>
      </div>
    </ConsolePage>
  );
}
