"use client";

import type { InstanceUpdates } from "@livepeer/api-client";
import { Button, useCopied } from "@livepeer/ui";
import { ArrowUpRight, Check, Copy } from "lucide-react";
import { useEffect, useRef } from "react";

import { ENDED, UpdateQuestion, UpdateStanding, useUpdating } from "../components/install-update";
import { Panel } from "../components/parts";
import { useOperatorCan } from "../shell/role";

const LINK = "inline-flex items-center gap-0.5 rounded-[6px] text-muted-foreground underline decoration-border underline-offset-4 outline-none transition-colors hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring [&_svg]:size-3.5";

/** Which version runs here and whether there is a newer one, with the one press that installs it where the server can. */
export function UpdatePanel({ updates: { by, state, version, next, notes, command, href, install = null } }: { updates: InstanceUpdates }) {
  const can = useOperatorCan();
  const updating = useUpdating(install);
  const { copied, copy } = useCopied(command ?? "");
  const going = updating.progress !== null && !ENDED.includes(updating.progress.state);
  // This page came from the version before, which may not match the one that answers now.
  const was = useRef(going);
  useEffect(() => {
    if (was.current && !going) window.location.reload();
    was.current = going;
  }, [going]);
  const ready = state === "ready" && !going;
  const title = going || state === "current" ? `Livepeer${version ? ` ${version}` : ""}`
    : state === "ready" ? (next ? `Livepeer ${next} is ready` : "An update is ready")
    : state === "unreachable" ? "GitHub couldn’t be reached to check"
    : "It isn’t known how old this version is";
  const says = going ? null
    : state === "current" ? "This is the newest version."
    : state !== "ready" ? (state === "unreachable" ? "Reload the page to try again." : by === "host" ? "Look where this is hosted." : null)
    : by === "helper" ? `You have ${version}. Your records are backed up first, and the old version comes back by itself if the new one doesn’t work.`
    : by === "command" ? `${version && next ? `You have ${version}. ` : ""}Paste this on your server, in Livepeer’s folder.${next ? " To update from here instead, run ./livepeer updates on, once." : ""}`
    : "It’s started and approved on GitHub.";
  return (
    <Panel title="Updates">
      <div className="rounded-card border border-hairline bg-card p-4">
        <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
          <div className="min-w-0 max-w-[62ch] flex-1 basis-[280px]">
            <p className="text-[15px] font-semibold leading-[22px]">{title}</p>
            {says ? <p className="mt-0.5 text-[13px] leading-[18px] text-muted-foreground">{says}</p> : null}
            {ready && notes ? <p className="mt-1.5 text-[13px]"><a href={notes} target="_blank" rel="noreferrer" className={LINK}>What’s new<ArrowUpRight aria-hidden /></a></p> : null}
          </div>
          {ready && by === "helper" && next ? (
            can("install_update") ? <Button variant="primary" disabled={updating.busy} onClick={() => updating.start(next)} className="max-md:w-full">Update</Button> : <p className="text-[13px] text-muted-foreground">An owner can install it.</p>
          ) : ready && by === "github" && href ? (
            <Button variant="primary" asChild className="max-md:w-full"><a href={href} target="_blank" rel="noreferrer">Open GitHub<ArrowUpRight aria-hidden /></a></Button>
          ) : null}
        </div>
        {command && by === "command" && (ready || state === "unknown") ? (
          <div className="mt-3 flex items-center gap-2 rounded-[12px] bg-secondary py-1.5 pl-3 pr-1.5">
            <code className="min-w-0 flex-1 font-mono text-[12px] leading-[18px] text-secondary-foreground [overflow-wrap:anywhere]">{command}</code>
            <Button size="sm" variant="ghost" onClick={copy}>{copied ? <><Check aria-hidden />Copied</> : <><Copy aria-hidden />Copy</>}</Button>
          </div>
        ) : null}
        {updating.progress || updating.error ? <div className="mt-3 border-t border-hairline pt-3"><UpdateStanding updating={updating} /></div> : null}
        <UpdateQuestion updating={updating} />
      </div>
    </Panel>
  );
}
