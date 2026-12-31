"use client";

import type { CharacterReport, ReportedKind, ReportedResult, ReportReason } from "@livepeer/api-client";
import { answered, Button, Sheet, VideoPlayer } from "@livepeer/ui";
import { useState } from "react";

import { label, moment } from "../components/format";
import { ConsolePage, Panel, Status } from "../components/parts";
import { Table } from "../components/table";
import { Ago, When } from "../components/when";
import { useOperatorCan } from "../shell/role";

/** Every report, of each kind. */
export interface ReportQueue {
  characters: CharacterReport[];
  results: ReportedResult[];
}

export interface ReportsViewProps {
  reports: ReportQueue;
  resolveCharacter: (id: string, outcome: "dismissed" | "hidden") => Promise<ReportQueue>;
  resolveResult: (id: string, outcome: "dismissed" | "removed") => Promise<ReportQueue>;
}

type Entry = { about: "character"; report: CharacterReport } | { about: "result"; report: ReportedResult };

const REASON_LABEL: Record<ReportReason, string> = {
  sexual: "Sexual content",
  hateful: "Hateful or harassing",
  violent: "Violent or dangerous",
  impersonation: "Pretends to be a real person",
  spam: "Spam or a scam",
  other: "Something else",
};

const STATE_LABEL: Record<Entry["report"]["state"], string> = { open: "open", dismissed: "kept", hidden: "taken down", removed: "deleted" };
const KIND_LABEL: Record<ReportedKind, string> = { image: "Picture", video: "Video", audio: "Audio clip", reply: "Reply" };

const nameOf = (entry: Entry): string => (entry.about === "character" ? entry.report.character_name : KIND_LABEL[entry.report.kind]);
/** What kind of thing it is about, and who or what is behind it. */
const about = (entry: Entry): string => {
  if (entry.about === "character") return entry.report.author ? `Character by ${entry.report.author}` : "Character";
  const made = entry.report.kind === "reply" ? "In a chat" : entry.report.app ? `Made with ${label(entry.report.app)}` : "Made here";
  return entry.report.sent_with ? `${made} · reported through “${entry.report.sent_with.name}”` : made;
};

/** Reports of what people made, of the agent's replies and of the characters people share, in one queue. The app stores require that each one gets a decision. */
export function ReportsView({ reports: initial, resolveCharacter, resolveResult }: ReportsViewProps) {
  const can = useOperatorCan();
  const [reports, setReports] = useState(initial);
  const [removing, setRemoving] = useState<CharacterReport | null>(null);
  const [reviewing, setReviewing] = useState<ReportedResult | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const all: Entry[] = [
    ...reports.characters.map((report) => ({ about: "character" as const, report })),
    ...reports.results.map((report) => ({ about: "result" as const, report })),
  ].sort((a, b) => b.report.created_at.localeCompare(a.report.created_at));
  const open = all.filter((entry) => entry.report.state === "open");
  const decided = all.filter((entry) => entry.report.state !== "open");

  const decide = async (id: string, act: () => Promise<ReportQueue>) => {
    setBusy(id);
    setError(null);
    try {
      setReports(await answered(act()));
    } catch {
      setError("That didn't go through. Nothing was changed.");
    }
    setBusy(null);
    setRemoving(null);
    setReviewing(null);
  };

  // On a phone's width the reason, the words and the age sit under the name, so a row is two columns and nothing scrolls sideways.
  const what = (entry: Entry) => (
    <span className="flex flex-col">
      <span className="font-medium">{nameOf(entry)}</span>
      <span className="text-[12px] text-subtle-foreground">{about(entry)}</span>
      <span className="mt-1 md:hidden">{REASON_LABEL[entry.report.reason]}</span>
      {entry.report.state === "open" && entry.report.note ? <span className="text-muted-foreground md:hidden">“{entry.report.note}”</span> : null}
      {entry.report.state === "open" ? <span className="mt-1 font-mono text-[11px] text-subtle-foreground md:hidden"><Ago at={entry.report.created_at} /></span> : null}
    </span>
  );

  // How long it has waited first: the stores hold the operator to a time, and the date alone doesn't say how much is left.
  const reported = (entry: Entry) => (
    <span className="flex flex-col items-end">
      <span className="text-foreground"><Ago at={entry.report.created_at} /></span>
      <span className="text-[11px] text-subtle-foreground"><When at={entry.report.created_at} /></span>
    </span>
  );

  const actions = (entry: Entry) =>
    entry.about === "result" ? (
      <Button size="sm" disabled={busy === entry.report.id} onClick={() => setReviewing(entry.report)}>Review</Button>
    ) : (
      <span className="flex justify-end gap-1.5 max-md:flex-col max-md:items-end">
        <Button size="sm" variant="ghost" disabled={busy === entry.report.id} onClick={() => decide(entry.report.id, () => resolveCharacter(entry.report.id, "dismissed"))}>Keep it up</Button>
        <Button size="sm" variant="destructive" disabled={busy === entry.report.id} onClick={() => setRemoving(entry.report)}>Take it down</Button>
      </span>
    );

  return (
    <ConsolePage title="Reports" description="What people here made, shared or were told in a chat, and someone reported. Leave it as it is, or take it away.">
      {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
      <Panel title={open.length === 0 ? "Open" : `Open (${open.length})`} description={open.length === 0 ? undefined : "People who report something here are never named. One sent through the API shows the key it came with."}>
        <Table
          caption="Open reports"
          rows={open}
          rowKey={(entry) => entry.report.id}
          calm
          empty="Nothing waiting. New reports appear here, and the App Store and Google Play expect each one decided within the time in your terms."
          columns={[
            { key: "what", header: "Reported", sort: (entry) => nameOf(entry), cell: what },
            { key: "reason", header: "Reason", sort: (entry) => REASON_LABEL[entry.report.reason], cell: (entry) => REASON_LABEL[entry.report.reason], wide: true },
            { key: "note", header: "Their words", cell: (entry) => entry.report.note ?? <span className="text-subtle-foreground">—</span>, wide: true },
            { key: "created", header: "Waiting", sort: (entry) => -Date.parse(entry.report.created_at), cell: reported, mono: true, align: "right", wide: true },
            ...(can("resolve_report") ? [{ key: "act", header: "", align: "right" as const, cell: actions }] : []),
          ]}
        />
      </Panel>
      {decided.length > 0 ? (
        <Panel title="Decided" className="mt-4">
          <Table
            caption="Decided reports"
            rows={decided}
            rowKey={(entry) => entry.report.id}
            empty=""
            columns={[
              { key: "what", header: "Reported", sort: (entry) => nameOf(entry), cell: what },
              { key: "reason", header: "Reason", sort: (entry) => REASON_LABEL[entry.report.reason], cell: (entry) => REASON_LABEL[entry.report.reason], wide: true },
              { key: "created", header: "When", sort: (entry) => moment(entry.report.created_at), cell: (entry) => <When at={entry.report.created_at} />, mono: true, wide: true },
              { key: "state", header: "Decision", sort: (entry) => STATE_LABEL[entry.report.state], align: "right", cell: (entry) => <Status value={entry.about === "result" && entry.report.kind === "reply" ? "closed" : STATE_LABEL[entry.report.state]} /> },
            ]}
          />
        </Panel>
      ) : null}

      <Sheet open={removing !== null} onOpenChange={(value) => !value && setRemoving(null)} title={`Take “${removing?.character_name ?? ""}” down?`} description="No one on this instance will see it again, and its other open reports close. Its author keeps their other characters.">
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setRemoving(null)}>Keep it up</Button>
          <Button variant="destructive" className="flex-1" disabled={busy !== null} onClick={() => removing && decide(removing.id, () => resolveCharacter(removing.id, "hidden"))}>Take it down</Button>
        </div>
      </Sheet>
      {reviewing ? (
        <ResultReview
          key={reviewing.id}
          report={reviewing}
          busy={busy !== null}
          onClose={() => setReviewing(null)}
          onDecide={(outcome) => decide(reviewing.id, () => resolveResult(reviewing.id, outcome))}
        />
      ) : null}
    </ConsolePage>
  );
}

/** One reported result, opened on purpose: nothing of it is loaded in the list. Deleting asks once more, since it can't be undone. */
function ResultReview({ report, busy, onClose, onDecide }: { report: ReportedResult; busy: boolean; onClose: () => void; onDecide: (outcome: "dismissed" | "removed") => void }) {
  const [deleting, setDeleting] = useState(false);
  const thing = KIND_LABEL[report.kind].toLowerCase();
  const isReply = report.kind === "reply";
  const keyOwner = report.sent_with && (report.sent_with.account_name ?? report.sent_with.account_id);
  if (deleting) {
    return (
      <Sheet open onOpenChange={(value) => !value && onClose()} title={`Delete this ${thing}?`} description="It goes from the library it was made in, for everyone who uses that library, and can't be brought back. Its other open reports close.">
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setDeleting(false)}>Go back</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => onDecide("removed")}>Delete it</Button>
        </div>
      </Sheet>
    );
  }
  return (
    <Sheet open onOpenChange={(value) => !value && onClose()} title={`Reported ${thing}`} description={isReply ? (report.there ? "It is in a private chat. You can read it, and nothing else said there, until you decide." : "Its words are gone, because whoever reported it has deleted their account.") : report.there ? "This is private to whoever made it. You can open it until you decide." : "Whoever made it has deleted it since, so there is nothing left to open."}>
      <div className="flex flex-col gap-4">
        {report.reply ? (
          <p tabIndex={0} aria-label="The reported reply" className="max-h-[40dvh] overflow-y-auto whitespace-pre-wrap break-words rounded-media bg-muted px-4 py-3 text-body text-foreground">{report.reply}</p>
        ) : report.video ? (
          <div className="relative aspect-video w-full overflow-hidden rounded-media ring-1 ring-hairline"><VideoPlayer src={report.video} className="absolute inset-0" /></div>
        ) : report.image ? (
          // eslint-disable-next-line @next/next/no-img-element -- a private file behind a short-lived address, which an image optimiser must not keep
          <img src={report.image} alt={`The reported ${thing}`} className="max-h-[40dvh] w-full rounded-media bg-muted object-contain ring-1 ring-hairline" />
        ) : report.audio ? (
          <audio src={report.audio} controls preload="metadata" aria-label="The reported audio clip" className="w-full" />
        ) : report.there ? (
          <p className="rounded-media bg-muted px-4 py-6 text-center text-body text-muted-foreground">This {thing} has no file that can be shown here. The words it was made from are below.</p>
        ) : null}
        <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-body">
          {report.prompt ? <Fact wide term={isReply ? "Answers" : "Made from"} value={report.prompt} /> : null}
          {report.app ? <Fact term="Made with" value={label(report.app)} /> : null}
          <Fact term="Reported as" value={REASON_LABEL[report.reason]} />
          {report.note ? <Fact wide term="Their words" value={report.note} /> : null}
          {report.sent_with ? <Fact term="Reported through" value={`API key “${report.sent_with.name}”`} /> : null}
          {keyOwner ? <Fact term="Key belongs to" value={keyOwner} /> : null}
          {report.end_user ? <Fact wide term="Their id for who reported it" value={report.end_user} /> : null}
        </dl>
        <div className="flex gap-2">
          <Button className="flex-1" disabled={busy} onClick={() => onDecide("dismissed")}>{report.there && !isReply ? "Leave it" : "Close the report"}</Button>
          {report.there && !isReply ? <Button variant="destructive" className="flex-1" disabled={busy} onClick={() => setDeleting(true)}>Delete it</Button> : null}
        </div>
      </div>
    </Sheet>
  );
}

const Fact = ({ term, value, wide = false }: { term: string; value: string; wide?: boolean }) => (
  <div className={wide ? "col-span-2" : "min-w-0"}>
    <dt className="text-caption text-subtle-foreground">{term}</dt>
    <dd className="mt-0.5 break-words text-foreground">{value}</dd>
  </div>
);
