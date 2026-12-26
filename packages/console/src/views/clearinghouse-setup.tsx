"use client";

import type { ClearinghouseSetup } from "@livepeer/api-client";
import { Button, cn, GrowingSurface, LAYOUT_SPRING, RollingNumber, StatusPill, SurfacePart, Travels, type StatusPillProps } from "@livepeer/ui";
import { ArrowLeft, Check, Copy } from "lucide-react";
import { motion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";

import { CarriesAcross, PAYMENTS_MARK, PAYMENTS_SURFACE } from "../components/carries-across";
import { EthMark } from "../components/eth-mark";
import { MoneyArrives } from "../components/money-arrives";
import { ConsolePage } from "../components/parts";
import { QrCode } from "../components/qr-code";
import { useCopied } from "../components/use-copied";

const LIMITS = [25, 50, 100, 250];

/** The steps as a person counts them. The first is theirs alone; the rest is where setup has got to. */
const COUNTED = { amount: 1, command: 2, preparing: 2, wallet: 3, eth: 4, starting: 4, ready: 4 } as const;
type StepName = keyof typeof COUNTED;

/** What setup says went wrong, in words that say what to do. The terminal has the detail. */
const AGAIN = "Your terminal says why. Run the same command again to carry on.";
const PROBLEMS: Record<NonNullable<ClearinghouseSetup["problem"]>, { title: string; about: string }> = {
  disk: { title: "Your server is out of disk space", about: "Free up some space, then run the same command again. It carries on from where it stopped." },
  rpc: { title: "Setup couldn\u2019t reach Arbitrum One", about: AGAIN },
  build: { title: "The payment service couldn\u2019t be built", about: AGAIN },
  start: { title: "Payments didn\u2019t start", about: `${AGAIN} Your ETH is safe.` },
  other: { title: "Setup stopped", about: AGAIN },
  quiet: { title: "Setup isn\u2019t running any more", about: "If you closed the terminal, run the same command again. It carries on from where it stopped." },
};

function Mark({ small = false }: { small?: boolean }) {
  return <Travels name="mark" resizes className={cn("mx-auto", small ? "size-[72px]" : "size-28")}><div style={PAYMENTS_MARK} className="size-full"><EthMark className="size-full" /></div></Travels>;
}

/** The way back, and how far along this is. */
function Top({ step, back }: { step: StepName; back: string | (() => void) }) {
  const at = COUNTED[step];
  const arrow = <ArrowLeft aria-hidden />;
  return (
    <div className="-mx-2.5 grid h-9 grid-cols-[36px_1fr_36px] items-center">
      {typeof back === "string" ? <Button size="icon-sm" variant="ghost" asChild><a href={back} aria-label="Back to Funding">{arrow}</a></Button> : <Button size="icon-sm" variant="ghost" aria-label="Back" onClick={back}>{arrow}</Button>}
      <div role="img" aria-label={`Step ${at} of 4`} className="flex justify-center gap-[5px]">
        {[1, 2, 3, 4].map((n) => <span key={n} className={cn("h-[3px] w-[18px] rounded-full", n <= at ? "bg-foreground" : "bg-foreground/10")} />)}
      </div>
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

function Amounts({ chosen, choose }: { chosen: number; choose: (amount: number) => void }) {
  const name = useId();
  return (
    <fieldset className="mt-3.5 grid grid-cols-4 rounded-full border border-hairline bg-muted p-1">
      <legend className="sr-only">How much jobs may spend</legend>
      {LIMITS.map((amount) => (
        <label key={amount} className={cn("relative flex h-10 cursor-pointer select-none items-center justify-center rounded-full text-[14px] font-medium transition-colors duration-200 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring", amount === chosen ? "text-foreground" : "text-muted-foreground hover:text-foreground")}>
          <input type="radio" name={name} value={amount} checked={amount === chosen} onChange={() => choose(amount)} className="sr-only" />
          {amount === chosen ? <motion.span layoutId={`${name}-thumb`} transition={LAYOUT_SPRING} className="absolute inset-0 rounded-full border border-hairline bg-card shadow-(--surface-lifted-depth)" /> : null}
          <span className="relative">${amount}</span>
        </label>
      ))}
    </fieldset>
  );
}

function SendEth({ setup, address, limit }: { setup: ClearinghouseSetup; address: string; limit: number }) {
  const { copied, copy } = useCopied(address);
  const more = setup.arrived_eth !== null;
  return (
    <>
      <Heading about={more ? `${setup.arrived_eth} ETH arrived, and is safe in your wallet.` : undefined}>{more ? "Send a little more ETH" : "Send ETH to your wallet"}</Heading>
      <SurfacePart className="mt-3.5 flex justify-center">
        <QrCode value={address} label="Copy the wallet’s address" onPress={copy}>
          <Travels name="mark" resizes className="size-full"><EthMark className="size-full" on="white" /></Travels>
        </QrCode>
      </SurfacePart>
      <SurfacePart>
        <p className="mt-3.5 flex flex-wrap items-baseline justify-center gap-x-2"><span className="text-[32px] font-semibold leading-10 tabular-nums tracking-[-0.03em]">{setup.send_eth} ETH{more ? " more" : ""}</span> <span className="text-[15px] text-muted-foreground">about ${setup.send_usd}</span></p>
        {more ? null : <p className="mt-1 text-balance text-muted-foreground"><span className="font-medium text-foreground">${limit} for jobs.</span> {setup.reserve_usd ? `About $${setup.reserve_usd} is a reserve you can take back.` : "The rest is a reserve you can take back."}</p>}
      </SurfacePart>
      <SurfacePart>
        <Exactly value={address} what="address" copied={copied} copy={copy} quiet />
        <p className="mt-3 text-balance text-[13px] text-muted-foreground"><span className="font-medium text-foreground">Send it on Arbitrum One.</span> Any wallet can, multisig and hardware ones too. Anyone who gets into your server could take all of it, reserve included.</p>
      </SurfacePart>
      <Status>{more ? "Waiting for the rest" : "Waiting for your ETH"}</Status>
    </>
  );
}

/** How often the page asks where setup has got to. */
const ASK_MS = 3000;

/** What the page follows: where setup has got to, and the price of ETH, which says what a limit takes to start. */
export interface ClearinghouseProgress {
  /** Null before the command is first run. */
  setup: ClearinghouseSetup | null;
  /** Dollars for one ETH, or null when it couldn't be read. */
  eth_usd: number | null;
}

export interface ClearinghouseSetupViewProps {
  setup: ClearinghouseSetup | null;
  /** Asks again. It fails while the instance restarts, which setup makes it do, and is then just asked again. */
  read: () => Promise<ClearinghouseProgress>;
  /** Goes on to Funding, once jobs can be paid for and that has been seen. */
  finished: () => void;
  /** What has to be in the wallet besides what jobs may spend, in ETH: the reserve, and the network's fees. */
  reserveEth: number;
  feesEth: number;
  /** Whether people sign in with the test sign-in, which stops working on the network. It is replaced first. */
  testSignIn: boolean;
  /** Where Back goes: the Funding page. */
  back: string;
}

/**
 * Setting up a clearinghouse of one's own. The work happens in a terminal on the server; this shows the one command to
 * run there, follows it, and says the one thing to do next. No key or password is ever asked for here.
 */
export function ClearinghouseSetupView({ setup: initial, read, finished, reserveEth, feesEth, testSignIn, back }: ClearinghouseSetupViewProps) {
  const [{ setup, eth_usd }, setProgress] = useState<Omit<ClearinghouseProgress, "eth_usd"> & { eth_usd?: number | null }>({ setup: initial });
  const [chosen, setChosen] = useState(50);
  const [picked, setPicked] = useState(false);
  const [counted, setCounted] = useState(false);
  const surface = useRef<HTMLDivElement>(null);
  const isCounted = useCallback(() => setCounted(true), []);
  useEffect(() => {
    if (testSignIn) return;
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const ask = async () => {
      const now = await read().catch(() => null);
      if (left) return;
      if (now) setProgress(now);
      if (now?.setup?.step !== "ready") timer = setTimeout(() => void ask(), ASK_MS);
    };
    void ask();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [read, testSignIn]);

  const limit = setup?.limit_usd ?? chosen;
  const command = `./livepeer clearinghouse --limit ${limit}`;
  const problem = setup?.problem ? PROBLEMS[setup.problem] : null;
  const step: StepName = setup?.step ?? (picked ? "command" : "amount");
  const shown = testSignIn ? "sign-in" : problem ? `${step}-stopped` : step;
  // Each step is read from its heading, whoever moved it on. The one that is leaving is still there, before the new one.
  const before = useRef(shown);
  useEffect(() => {
    if (before.current === shown) return;
    before.current = shown;
    [...(surface.current?.querySelectorAll<HTMLElement>("h2") ?? [])].at(-1)?.focus({ preventScroll: true });
  }, [shown]);

  const content = () => {
    if (testSignIn) {
      return (
        <>
          <Top step="amount" back={back} />
          <Mark small />
          <Heading about="It still uses the test sign-in, which stops working once it pays for jobs. Run this in your Livepeer folder, sign in again, then come back here.">Give this instance its own sign-in first</Heading>
          <Command command="./livepeer setup --identity" />
        </>
      );
    }
    if (problem) {
      return (
        <>
          <Top step={step} back={back} />
          <Mark small />
          <div role="alert"><Heading about={problem.about}>{problem.title}</Heading></div>
          <Command command={command} />
          <Status tone="stopped">Setup stopped</Status>
        </>
      );
    }
    switch (step) {
      case "amount":
        return (
          <>
            <Top step={step} back={back} />
            <Mark />
            <Heading>How much for jobs?</Heading>
            <SurfacePart><p className="text-[60px] font-semibold leading-[68px] tracking-[-0.045em]"><RollingNumber value={chosen} format={(value) => `$${value}`} /></p></SurfacePart>
            <SurfacePart><Amounts chosen={chosen} choose={setChosen} /></SurfacePart>
            <SurfacePart>
              {/* Empty until the price has been asked for, so the words don't change under the reader. */}
              <p className="mt-3.5 min-h-5 text-balance text-muted-foreground">
                {eth_usd === undefined ? null : eth_usd ? <><span className="font-medium text-foreground">About ${Math.round(chosen + (reserveEth + feesEth) * eth_usd)} to start.</span> The rest is a reserve you can take back.</> : <><span className="font-medium text-foreground">${chosen} and {reserveEth} ETH to start.</span> The ETH is a reserve you can take back.</>}
              </p>
            </SurfacePart>
            <SurfacePart><Button size="lg" variant="primary" className="mt-[18px] w-full" onClick={() => setPicked(true)}>Continue</Button></SurfacePart>
          </>
        );
      case "command":
        return (
          <>
            <Top step={step} back={() => setPicked(false)} />
            <Mark small />
            <Heading about="Run it in your Livepeer folder. It starts your clearinghouse, the service that pays for each job.">Run one command on your server</Heading>
            <Command command={command} />
            <Status first>Waiting for your server</Status>
          </>
        );
      case "preparing":
        return (
          <>
            <Top step={step} back={back} />
            <Mark small />
            <Heading about="It&rsquo;s getting the payment service ready, which takes several minutes the first time.">Your server is connected</Heading>
            <Status>Getting ready</Status>
          </>
        );
      case "wallet":
        return (
          <>
            <Top step={step} back={back} />
            <Mark small />
            <Heading about="The key stays on your server. This page never sees it.">Choose a wallet in your terminal</Heading>
            <SurfacePart>
              <dl className="mt-[18px] grid gap-1.5 text-left">
                <div className="rounded-2xl bg-muted px-4 py-3"><dt className="font-medium">Make a new one</dt><dd className="text-[13px] text-muted-foreground">What we recommend. You save its file and password in your password manager.</dd></div>
                <div className="rounded-2xl bg-muted px-4 py-3"><dt className="font-medium">Use my own</dt><dd className="text-[13px] text-muted-foreground">The file and password of one you use for nothing else.</dd></div>
              </dl>
            </SurfacePart>
            <Status>Waiting for you in the terminal</Status>
          </>
        );
      case "eth":
        return (
          <>
            <Top step={step} back={back} />
            {setup?.address ? <SendEth setup={setup} address={setup.address} limit={limit} /> : null}
          </>
        );
      case "starting":
        return (
          <>
            <Top step={step} back={back} />
            <Mark />
            <Heading about="The first start takes several minutes. This page may lose touch with your server for a moment.">Your ETH arrived</Heading>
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
