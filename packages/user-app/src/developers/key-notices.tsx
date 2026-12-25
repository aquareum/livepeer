"use client";

import type { KeyNoticesState, NoticeResult } from "@livepeer/api-client";
import { Button, Field, Input, Sheet } from "@livepeer/ui";
import { useState, type FormEvent } from "react";

import { CodeBlock } from "./code-block";
import type { SharedKeyRow } from "./shared-keys";

/** What an owner can do about where a key's app is told that a generation has ended. */
export interface NoticeChanges {
  setNotices: (id: string, url: string) => Promise<{ notices: KeyNoticesState; secret: string } | { refused: string }>;
  removeNotices: (id: string) => Promise<boolean>;
  testNotices: (id: string) => Promise<NoticeResult>;
}

const when = (at: string) => new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date(at));
const FAILED = "That didn’t go through. Try again.";

const EXAMPLE = `{
  "type": "generation.succeeded",
  "timestamp": "2026-12-25T12:00:00.000Z",
  "data": {
    "id": "gen_…",
    "state": "succeeded",
    "media_id": "med_…",
    "failure_code": null
  }
}`;

/** Where a shared key's app is told that a generation has ended, so its server doesn't have to keep asking. */
export function KeyNoticesSheet({ about, change, onChange, onClose }: { about: SharedKeyRow | null; change: NoticeChanges; onChange: (row: SharedKeyRow) => void; onClose: () => void }) {
  return (
    <Sheet open={about !== null} onOpenChange={(open) => !open && onClose()} title="Notices" description={`When something ${about?.label ?? ""} started is done, or fails, your server is told. It doesn’t have to keep asking.`}>
      {about ? <Notices key={about.id} about={about} change={change} onChange={onChange} onClose={onClose} /> : null}
    </Sheet>
  );
}

function Notices({ about, change, onChange, onClose }: { about: SharedKeyRow; change: NoticeChanges; onChange: (row: SharedKeyRow) => void; onClose: () => void }) {
  const [notices, setNotices] = useState(about.notices);
  const [url, setUrl] = useState("");
  const [replacing, setReplacing] = useState(false);
  const [secret, setSecret] = useState<string | null>(null);
  const [busy, setBusy] = useState<"save" | "test" | "stop" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const changed = (next: KeyNoticesState | null) => {
    setNotices(next);
    onChange({ ...about, notices: next });
  };
  const during = async (what: "save" | "test" | "stop", work: () => Promise<void>) => {
    setBusy(what);
    setError(null);
    await work().catch(() => setError(FAILED));
    setBusy(null);
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    void during("save", async () => {
      const result = await change.setNotices(about.id, url);
      if ("refused" in result) return setError(result.refused);
      changed(result.notices);
      setSecret(result.secret);
      setReplacing(false);
      setUrl("");
    });
  };
  const test = () =>
    during("test", async () => {
      const result = await change.testNotices(about.id);
      if (notices) changed({ ...notices, last_at: new Date().toISOString(), problem: result.sent ? null : result.problem });
    });
  const stop = () =>
    during("stop", async () => {
      await change.removeNotices(about.id);
      changed(null);
      setSecret(null);
    });

  const problem = error ? <p role="alert" className="text-caption text-destructive">{error}</p> : null;
  if (!notices || replacing) {
    return (
      <form onSubmit={save} className="flex flex-col gap-4">
        <Field label="Address on your server" hint={replacing ? "It replaces the one in use, and comes with a new signing secret." : "It has to start with https:// and be reachable from the internet."}>
          <Input value={url} onChange={(event) => setUrl(event.target.value)} type="url" inputMode="url" placeholder="https://api.example.com/video-done" maxLength={2000} autoFocus required />
        </Field>
        {problem}
        <div className="flex gap-2">
          {replacing ? <Button className="flex-1" onClick={() => setReplacing(false)}>Cancel</Button> : null}
          <Button type="submit" variant="primary" className="flex-1" disabled={busy !== null || url.trim() === ""}>{busy === "save" ? "Saving…" : "Save address"}</Button>
        </div>
      </form>
    );
  }
  return (
    <div className="flex min-w-0 flex-col gap-4">
      <div>
        <p className="text-caption text-muted-foreground">Sent to</p>
        <p className="font-mono text-[13px] [overflow-wrap:anywhere]">{notices.host}</p>
        <p role="status" className={notices.problem ? "mt-1 text-caption text-destructive" : "mt-1 text-caption text-muted-foreground"}>
          {!notices.last_at ? "Nothing has been sent yet." : notices.problem ? `The last one, ${when(notices.last_at)} UTC, didn’t arrive: ${notices.problem}.` : `The last one arrived, ${when(notices.last_at)} UTC.`}
        </p>
      </div>
      {secret ? (
        <div className="min-w-0">
          <p className="mb-2 text-caption font-medium">Copy the signing secret now. It’s only shown once.</p>
          <CodeBlock code={secret} fold="code" />
        </div>
      ) : null}
      <div className="min-w-0">
        <p className="mb-2 text-caption font-medium">What your server gets</p>
        <CodeBlock code={EXAMPLE} />
        <p className="mt-2 text-caption text-muted-foreground">
          Answer with any 2xx status within 10 seconds. Otherwise it’s sent again, up to five times over about nine hours. Check the signature with a <a href="https://www.standardwebhooks.com" target="_blank" rel="noreferrer" className="text-foreground underline underline-offset-2">Standard Webhooks</a> library and the signing secret.
        </p>
      </div>
      {problem}
      <Button variant={secret ? "secondary" : "primary"} disabled={busy !== null} onClick={() => void test()}>{busy === "test" ? "Sending…" : "Send a test"}</Button>
      <div className="flex gap-2">
        <Button variant="ghost" className="flex-1" disabled={busy !== null} onClick={() => setReplacing(true)}>Change address</Button>
        <Button variant="ghost" className="flex-1" disabled={busy !== null} onClick={() => void stop()}>{busy === "stop" ? "Stopping…" : "Stop notices"}</Button>
      </div>
      {secret ? <Button variant="primary" onClick={onClose}>Done</Button> : null}
    </div>
  );
}
