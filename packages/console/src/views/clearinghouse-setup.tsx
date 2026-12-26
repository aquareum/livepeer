"use client";

import type { ClearinghouseSetup } from "@livepeer/api-client";
import { Button, Chip } from "@livepeer/ui";
import { ArrowLeft, Check, Copy, LoaderCircle, TriangleAlert } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { Copyable } from "../components/copyable";
import { ConsolePage } from "../components/parts";
import { QrCode } from "../components/qr-code";

const LIMITS = [25, 50, 100, 250];

type Standing = "done" | "now" | "next";

/** One step. Only the current one is open: a finished one keeps its result in a line, a later one only its name. */
function Step({ n, title, standing, result, children }: { n: number; title: string; standing: Standing; result?: string | null; children?: ReactNode }) {
  const mark = { done: "bg-brand-fill text-background", now: "bg-foreground text-background", next: "border border-hairline text-muted-foreground" }[standing];
  return (
    <li aria-current={standing === "now" ? "step" : undefined} className="flex gap-3 p-5 md:gap-4">
      <span aria-hidden className={`flex size-6 shrink-0 items-center justify-center rounded-full font-mono text-[12px] ${mark}`}>{standing === "done" ? <Check className="size-3.5" strokeWidth={3} /> : n}</span>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4">
          <h2 className={`text-[14px] leading-6 ${standing === "next" ? "font-medium text-muted-foreground" : "font-semibold"}`}>{title}{standing === "done" ? <span className="sr-only"> (done)</span> : null}</h2>
          {standing === "done" && result ? <span className="text-[13px] text-muted-foreground">{result}</span> : null}
        </div>
        {standing === "now" ? children : null}
      </div>
    </li>
  );
}

const Waiting = ({ children }: { children: ReactNode }) => (
  <p role="status" className="mt-5 flex items-center gap-2 border-t border-hairline pt-4"><LoaderCircle aria-hidden className="size-4 shrink-0 text-muted-foreground motion-safe:animate-spin" />{children}</p>
);

const Notice = ({ title, children }: { title: string; children: ReactNode }) => (
  <div role="alert" className="mt-4 flex gap-2.5 rounded-field bg-muted p-3">
    <TriangleAlert aria-hidden className="mt-0.5 size-4 shrink-0 text-warning" />
    <div><p className="font-medium">{title}</p><p className="mt-0.5 text-muted-foreground">{children}</p></div>
  </div>
);

/** What setup says went wrong, in words that say what to do. The terminal has the detail. */
const PROBLEMS: Record<NonNullable<ClearinghouseSetup["problem"]>, { title: string; about: string }> = {
  disk: { title: "Setup stopped: your server is out of disk space", about: "Free up some space, then run the same command again. It carries on from where it stopped." },
  rpc: { title: "Setup stopped: it couldn\u2019t reach Arbitrum One", about: "Your terminal says why. Run the same command again to carry on." },
  build: { title: "Setup stopped: the payment service couldn\u2019t be built", about: "Your terminal says why. Run the same command again to carry on." },
  start: { title: "Setup stopped: payments didn\u2019t start", about: "Your terminal says why. Run the same command again to carry on. Your ETH is safe." },
  other: { title: "Setup stopped", about: "Your terminal says why. Run the same command again to carry on." },
  quiet: { title: "Setup isn\u2019t running any more", about: "If you closed the terminal, run the same command again. It carries on from where it stopped." },
};

function Command({ command }: { command: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    // A browser refuses this on a page that isn't served over HTTPS. The command is on screen to select by hand.
    try {
      await navigator.clipboard.writeText(command);
    } catch {
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div className="mt-2 flex items-center gap-2 rounded-field bg-muted py-2 pl-3 pr-2">
      <code className="min-w-0 flex-1 break-words font-mono text-[12.5px] leading-6">{command}</code>
      <Button size="sm" variant="primary" aria-label="Copy the command" onClick={() => void copy()}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button>
    </div>
  );
}

const STEPS: Record<ClearinghouseSetup["step"], number> = { preparing: 1, wallet: 2, eth: 3, starting: 4, ready: 5 };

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
  /** Goes on to Funding, once jobs can be paid for. */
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
  useEffect(() => {
    if (testSignIn) return;
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const ask = async () => {
      const now = await read().catch(() => null);
      if (left) return;
      if (now) setProgress(now);
      if (now?.setup?.step === "ready") finished();
      else timer = setTimeout(() => void ask(), ASK_MS);
    };
    void ask();
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [read, finished, testSignIn]);
  const limit = setup?.limit_usd ?? chosen;
  const command = `./livepeer clearinghouse --limit ${limit}`;
  const at = setup ? STEPS[setup.step] : 1;
  const standing = (n: number): Standing => (n < at ? "done" : n === at ? "now" : "next");
  const problem = setup?.problem ? PROBLEMS[setup.problem] : null;
  // A step that stopped says so where it stopped, with the command that carries it on.
  const stopped = problem ? <><Notice title={problem.title}>{problem.about}</Notice><div className="mt-4"><Command command={command} /></div></> : null;
  const actions = <Button size="sm" variant="ghost" asChild><a href={back}><ArrowLeft />Back</a></Button>;
  if (testSignIn) {
    return (
      <ConsolePage narrow title="Set up payments" description="Give this instance its own sign-in first." actions={actions}>
        <div className="rounded-card border border-hairline bg-card p-5 text-[13px] leading-5">
          <p>This instance still uses the test sign-in, which stops working once it pays for jobs. Run this in your Livepeer folder, sign in again, then come back here.</p>
          <Command command="./livepeer setup --identity" />
        </div>
      </ConsolePage>
    );
  }
  return (
    <ConsolePage narrow title="Set up payments" description="Run one command on your server, then send ETH to your wallet." actions={actions}>
      <ol className="divide-y divide-hairline rounded-card border border-hairline bg-card text-[13px] leading-5">
        <Step n={1} title="Run one command on your server" standing={standing(1)} result={`$${limit} limit`}>
          {stopped ?? (setup ? (
            <>
              <p className="mt-3 text-muted-foreground">Your server is connected. It&rsquo;s getting the payment service ready, which takes several minutes the first time.</p>
              <Waiting>Getting ready</Waiting>
            </>
          ) : (
            <>
              <p id="limit" className="mt-3">How much may this instance spend to start with?</p>
              <div className="mt-2 grid max-w-sm grid-cols-4 gap-2" role="radiogroup" aria-labelledby="limit">
                {LIMITS.map((amount) => <Chip key={amount} role="radio" aria-checked={amount === limit} selected={amount === limit} className="justify-center" onClick={() => setChosen(amount)}>${amount}</Chip>)}
              </div>
              <p className="mt-2.5 min-h-5 text-muted-foreground">
                {/* Nothing until the price has been asked for, so the words don't change under the reader. */}
                {eth_usd === undefined ? null : eth_usd ? <><span className="text-foreground">${limit} for jobs, about ${Math.round(limit + (reserveEth + feesEth) * eth_usd)} to start.</span> The rest is a reserve you can take back.</> : <><span className="text-foreground">${limit} for jobs, plus {reserveEth} ETH to start.</span> The ETH is a reserve you can take back.</>}
              </p>
              <p className="mt-5">Run this in your Livepeer folder</p>
              <Command command={command} />
              <p className="mt-2 text-muted-foreground">It starts your clearinghouse, the service that pays for each job.</p>
              <Waiting>Waiting for your server</Waiting>
            </>
          ))}
        </Step>
        <Step n={2} title="Choose a wallet in your terminal" standing={standing(2)} result={setup?.wallet === "new" ? "New wallet, saved" : setup?.wallet === "own" ? "Your own wallet" : null}>
          {stopped ?? (
            <>
              <p className="mt-3 text-muted-foreground"><span className="font-medium text-foreground">Make a new one</span> is what we recommend. It&rsquo;s made on your server, and you save its file and password in your password manager.</p>
              <p className="mt-2 text-muted-foreground"><span className="font-medium text-foreground">Use my own</span> takes the file and password of a wallet you use for nothing else.</p>
              <p className="mt-2 text-muted-foreground">The key stays on your server. This page never sees it.</p>
              <Waiting>Waiting for you in the terminal</Waiting>
            </>
          )}
        </Step>
        <Step n={3} title={setup?.arrived_eth ? "Send a little more ETH" : "Send ETH to your wallet"} standing={standing(3)}>
          {stopped ?? (setup?.address && setup.send_eth ? (
            <>
              {setup.arrived_eth ? <Notice title={`${setup.arrived_eth} ETH arrived. Send ${setup.send_eth} ETH more`}>What you sent is safe in your wallet.</Notice> : null}
              <div className="mt-4 flex flex-col gap-5 sm:flex-row">
                <div className="self-center sm:self-start"><QrCode value={setup.address} label="QR code of the wallet’s address" /></div>
                <div className="flex min-w-0 flex-1 flex-col gap-4">
                  <div>
                    <p className="text-muted-foreground">Send</p>
                    <p className="text-lead font-semibold">{setup.send_eth} ETH <span className="text-[13px] font-normal text-muted-foreground">about ${setup.send_usd}</span></p>
                  </div>
                  <Copyable label="On Arbitrum One, to" value={setup.address} />
                </div>
              </div>
              <dl className="mt-5 divide-y divide-hairline rounded-field border border-hairline">
                <div className="flex items-start justify-between gap-6 p-3"><dt className="font-medium">For jobs</dt><dd className="shrink-0 font-medium">${limit}</dd></div>
                {setup.reserve_usd ? <div className="flex items-start justify-between gap-6 p-3"><dt><span className="font-medium">Reserve</span><span className="block text-muted-foreground">GPU operators ask for it. You can take it back.</span></dt><dd className="shrink-0 font-medium">about ${setup.reserve_usd}</dd></div> : null}
              </dl>
              <p className="mt-4 text-muted-foreground">Any wallet can send it, multisig and hardware ones too. Anyone who gets into your server could take all of it, reserve included.</p>
              <Waiting>{setup.arrived_eth ? "Waiting for the rest" : "Waiting for your ETH"}</Waiting>
            </>
          ) : null)}
        </Step>
        <Step n={4} title="Ready to run jobs" standing={standing(4)}>
          {stopped ?? (
            <>
              <p className="mt-3 text-muted-foreground">Your ETH arrived. Payments are starting, which takes several minutes the first time. This page may lose touch with your server for a moment while it does.</p>
              <Waiting>Starting payments</Waiting>
            </>
          )}
        </Step>
      </ol>
    </ConsolePage>
  );
}
