"use client";

import type { Character, ReportReason } from "@livepeer/api-client/types";
import { Button, cn, Popover, PopoverClose, PopoverContent, PopoverTrigger, Sheet } from "@livepeer/ui";
import { Ban, Flag, MoreHorizontal } from "lucide-react";
import { useState } from "react";

import { ReportForm, type ReportOutcome } from "../reporting/report-form";
import { useLink } from "../shell/link";

export interface CharacterModerationProps {
  character: Character;
  /** The instance's name, so the person knows who reads the report. */
  instanceName: string;
  /** Where a guest signs in first. Absent when someone is signed in. */
  signInHref?: string | undefined;
  report: (reason: ReportReason, note: string | null) => Promise<ReportOutcome>;
  block: () => Promise<void>;
}

/** Report and Block for someone else's character: what the app stores require of shared characters. */
export function CharacterModeration({ character, instanceName, signInHref, report, block }: CharacterModerationProps) {
  const Link = useLink();
  const [reporting, setReporting] = useState(false);
  const [blocking, setBlocking] = useState(false);
  const item = "flex h-9 w-full items-center gap-2.5 rounded-field px-2.5 text-left text-body transition-colors hover:bg-hover focus-visible:bg-hover outline-none [&_svg]:size-4";

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`More for ${character.name}`}><MoreHorizontal /></Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[220px]">
          {signInHref ? (
            <>
              <Link href={signInHref} className={item}><Flag />Report {character.name}…</Link>
              <Link href={signInHref} className={cn(item, "text-destructive")}><Ban />Block {character.name}</Link>
            </>
          ) : (
            <>
              <PopoverClose asChild>
                <button type="button" className={item} onClick={() => setReporting(true)}><Flag />Report {character.name}…</button>
              </PopoverClose>
              <PopoverClose asChild>
                <button type="button" className={cn(item, "text-destructive")} onClick={() => setBlocking(true)}><Ban />Block {character.name}</button>
              </PopoverClose>
            </>
          )}
        </PopoverContent>
      </Popover>

      <ReportSheet open={reporting} onOpenChange={setReporting} character={character} instanceName={instanceName} report={report} />
      <BlockSheet open={blocking} onOpenChange={setBlocking} character={character} block={block} />
    </>
  );
}

function ReportSheet({ open, onOpenChange, character, instanceName, report }: { open: boolean; onOpenChange: (open: boolean) => void; character: Character; instanceName: string; report: CharacterModerationProps["report"] }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange} title={`Report ${character.name}`} description={`The people who run ${instanceName} will see it. They won't see who sent it.`}>
      <ReportForm
        question="Why are you reporting this character?"
        thanks={`Thanks. The people who run ${instanceName} will look at it. You can also block ${character.name} so you don't see them again.`}
        report={report}
        onDone={() => onOpenChange(false)}
      />
    </Sheet>
  );
}

function BlockSheet({ open, onOpenChange, character, block }: { open: boolean; onOpenChange: (open: boolean) => void; character: Character; block: CharacterModerationProps["block"] }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await block();
    } catch {
      setError(`${character.name} isn't blocked. Check your connection and try again.`);
      setBusy(false);
    }
  };
  return (
    <Sheet open={open} onOpenChange={(next) => { onOpenChange(next); if (!next) setError(null); }} title={`Block ${character.name}?`} description={character.author ? `You won't see ${character.name} or anything else by ${character.author} again.` : `You won't see ${character.name} or anything else by whoever made them again.`}>
      {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
      <div className="flex gap-2">
        <Button className="flex-1" onClick={() => onOpenChange(false)}>Cancel</Button>
        <Button variant="destructive" className="flex-1" disabled={busy} onClick={confirm}>{busy ? "Blocking…" : "Block"}</Button>
      </div>
    </Sheet>
  );
}
