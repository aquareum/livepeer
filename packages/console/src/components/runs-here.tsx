"use client";

import { Button, Input, Sheet, useCopied } from "@livepeer/ui";
import { Check, Copy, Laptop, X } from "lucide-react";
import { useState } from "react";

import { domainIn, moveCommands, RUNS_HERE_COOKIE } from "./runs-here-state";

export interface RunsHereProps {
  /** The instance's name. */
  name: string;
  /** Where its code is, to get it onto a server. */
  repository: string;
}

function Step({ number, title, command }: { number: number; title: string; command: string }) {
  const { copied, copy } = useCopied(command);
  return (
    <li className="flex gap-3">
      <span aria-hidden className="mt-0.5 inline-flex size-5 shrink-0 items-center justify-center rounded-full border border-input font-mono text-[11px] text-muted-foreground">{number}</span>
      <div className="min-w-0 flex-1">
        <p className="text-body">{title}</p>
        <div className="mt-2 flex items-start gap-2 rounded-field bg-muted py-1 pl-3 pr-1">
          <code className="min-w-0 flex-1 select-all whitespace-pre-wrap py-1.5 font-mono text-[12px] leading-5 [overflow-wrap:anywhere]">{command}</code>
          <Button variant="ghost" size="icon-sm" aria-label={copied ? "Copied" : `Copy command ${number}`} onClick={copy}>{copied ? <Check /> : <Copy />}</Button>
        </div>
      </div>
    </li>
  );
}

/** Said on an instance that answers only on the computer it runs on: what that means for its keys, and how to move it. */
export function RunsHere({ name, repository }: RunsHereProps) {
  const [closed, setClosed] = useState(false);
  const [moving, setMoving] = useState(false);
  const [typed, setTyped] = useState("");
  if (closed) return null;
  const close = () => {
    document.cookie = `${RUNS_HERE_COOKIE}=closed; path=/; max-age=31536000; samesite=lax`;
    setClosed(true);
  };
  const { pack, send, open } = moveCommands(domainIn(typed), repository);
  return (
    <>
      <section aria-label="Where this runs" className="relative mb-3 flex flex-wrap items-center gap-3 rounded-card border border-hairline bg-card py-3 pl-4 pr-2 text-[13px]">
        <Laptop aria-hidden className="size-4 shrink-0 text-muted-foreground max-sm:mt-0.5 max-sm:self-start" strokeWidth={1.75} />
        <p className="min-w-0 flex-1 text-pretty leading-5 text-muted-foreground max-sm:basis-[calc(100%-28px)] max-sm:pr-9">
          <span className="font-medium text-foreground">{name} is running on this computer.</span> Your API keys stop working when it’s off or asleep, and other devices can’t reach it.
        </p>
        <Button size="sm" className="max-sm:ml-7" onClick={() => setMoving(true)}>Move to a server</Button>
        <Button variant="ghost" size="icon-sm" aria-label="Close this notice" className="max-sm:absolute max-sm:right-2 max-sm:top-1.5" onClick={close}><X /></Button>
      </section>
      <Sheet open={moving} onOpenChange={setMoving} title="Move to a server" description="Your keys, people, videos and wallet go with it. You need a server and a domain that points at it." className="sm:w-[min(560px,calc(100vw-32px))]">
        <label className="mb-5 block">
          <span className="mb-1.5 block text-caption font-medium">Your domain</span>
          <Input value={typed} onChange={(event) => setTyped(event.target.value)} placeholder="video.example.com" inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} />
        </label>
        <ol className="flex flex-col gap-5">
          <Step number={1} title={`In ${name}’s folder on this computer, pack everything into one locked file.`} command={pack} />
          <Step number={2} title="Send the file to your server." command={send} />
          <Step number={3} title="Sign in to the server as root, and open it there." command={open} />
        </ol>
        <p className="mt-5 border-t border-hairline pt-4 text-caption text-muted-foreground">Step 1 turns {name} off here, so let any video finish first. Afterwards, give your apps the new address. Their keys stay the same.</p>
      </Sheet>
    </>
  );
}
