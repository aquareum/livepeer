"use client";

import { MEMORY_LIMITS } from "@livepeer/api-client/memory";
import type { Preferences } from "@livepeer/api-client/types";
import { Button, Card, EmptyState, Row, Sheet, Switch, Textarea } from "@livepeer/ui";
import { CloudOff, NotebookPen, Plus } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import { MemoryFileRefused, exportMemories, exportName, importMemories } from "../memory/carry-memories";
import { browserMemories, type DeviceMemories } from "../memory/device-memories";
import type { MemoryCalls } from "../memory/device-memory";
import type { KeptMemory } from "../memory/kept-memory";
import { forgetMemory, memoryText, rewriteMemory, writeMemory } from "../memory/write-memory";
import { useLink } from "../shell/link";

export interface MemorySettingsProps {
  initial: Pick<Preferences, "memory" | "makeMemories">;
  update: (patch: Partial<Preferences>) => Promise<Preferences>;
  /** Whose memories on this device these are: the person and the account they're working in. */
  deviceAccount: string;
  /** Makes a memory findable by meaning. Null when it couldn't, and the memory is found by its words. */
  embedTexts: MemoryCalls["embedTexts"];
  /** Whether the agent has a language model to answer with. Without one nothing new is remembered or used. */
  chatAvailable: boolean;
  /** Where the memories are kept. The browser's own store, unless a test hands in another. */
  store?: DeviceMemories;
}

/** Hands the person a file to save, made in the browser. It never passes through the instance. */
function saveFile(name: string, contents: string) {
  const url = URL.createObjectURL(new Blob([contents], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  URL.revokeObjectURL(url);
}

const count = (n: number) => `${n} ${n === 1 ? "memory" : "memories"}`;

const day = (value: string) => new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(new Date(value));

/** A memory being written or changed: the text, and the two ways out. */
function Editor({ initial, saveLabel, busy, onSave, onCancel, children }: { initial: string; saveLabel: string; busy: boolean; onSave: (text: string) => void; onCancel: () => void; children?: React.ReactNode }) {
  const [text, setText] = useState(initial);
  const clean = memoryText(text);
  return (
    <form
      className="px-4 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (clean) onSave(clean);
      }}
    >
      <Textarea autoFocus rows={2} maxLength={MEMORY_LIMITS.text} value={text} onChange={(event) => setText(event.target.value)} aria-label="Memory" placeholder="Prefers handheld shots in natural light." />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Button type="submit" size="sm" variant="primary" disabled={busy || !clean || clean === initial}>{saveLabel}</Button>
        <Button size="sm" variant="ghost" onClick={onCancel}>Cancel</Button>
        <span className="ml-auto flex items-center gap-2">{children}</span>
      </div>
    </form>
  );
}

/** One kept memory. It opens in place to be changed or deleted. */
function Line({ memory, open, busy, onToggle, onSave, onDelete }: { memory: KeptMemory; open: boolean; busy: boolean; onToggle: () => void; onSave: (text: string) => void; onDelete: () => void }) {
  const Link = useLink();
  if (open) {
    return (
      <Editor initial={memory.text} saveLabel="Save" busy={busy} onSave={onSave} onCancel={onToggle}>
        {memory.conversation_id ? (
          <Button asChild size="sm" variant="ghost">
            <Link href={`/studio/chat/${memory.conversation_id}`}>Open the conversation</Link>
          </Button>
        ) : null}
        <Button size="sm" variant="ghost" className="text-destructive hover:text-destructive" disabled={busy} onClick={onDelete}>Delete</Button>
      </Editor>
    );
  }
  return (
    <button type="button" aria-expanded={false} onClick={onToggle} className="block min-h-[56px] w-full px-4 py-3 text-left transition-colors duration-200 hover:bg-hover">
      <span className="block text-body text-foreground">{memory.text}</span>
      <span className="mt-0.5 block font-mono text-caption text-subtle-foreground">
        {day(memory.created_at)} · {memory.source === "written" ? "written by you" : "from a conversation"}
      </span>
    </button>
  );
}

/**
 * What the agent remembers across conversations (`docs/memory.md`): the person's two choices, and the memories
 * this browser keeps, which they can read, correct, add to and delete. The memories never leave the browser
 * except with a message, so everything below the switches is read from and written to the device.
 */
export function MemorySettings({ initial, update, deviceAccount, embedTexts, chatAvailable, store = browserMemories }: MemorySettingsProps) {
  const [preferences, setPreferences] = useState(initial);
  const [memories, setMemories] = useState<KeptMemory[] | "unreadable" | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [imported, setImported] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  const read = useCallback(async () => {
    setMemories(null);
    setMemories(await store.list(deviceAccount).catch(() => "unreadable" as const));
  }, [store, deviceAccount]);
  useEffect(() => {
    void read();
  }, [read]);

  const save = async (patch: Partial<Preferences>) => {
    const previous = preferences;
    setPreferences({ ...preferences, ...patch });
    setError(null);
    try {
      const saved = await update(patch);
      setPreferences({ memory: saved.memory, makeMemories: saved.makeMemories });
    } catch {
      setPreferences(previous);
      setError("That change didn’t save. Try again.");
    }
  };

  /** Runs one change to the device's memories, then shows what the device now holds. */
  const change = async (work: () => Promise<unknown>, failed: string, say?: (cause: unknown) => string | null) => {
    setBusy(true);
    setError(null);
    try {
      await work();
      setOpen(null);
      setAdding(false);
      setMemories(await store.list(deviceAccount));
    } catch (cause) {
      setError(say?.(cause) ?? failed);
    } finally {
      setBusy(false);
    }
  };

  const kept = Array.isArray(memories) ? memories : [];

  const openFile = async (file: File) => {
    setImported(null);
    await change(
      async () => {
        const { added, alreadyHere } = await importMemories(store, deviceAccount, await file.text(), { embedTexts });
        setImported(added === 0 && alreadyHere > 0 ? "Everything in that file is already here." : `Added ${count(added)}.${alreadyHere > 0 ? ` ${alreadyHere} ${alreadyHere === 1 ? "was" : "were"} already here.` : ""}`);
      },
      "That file couldn’t be read. Try again.",
      (cause) => (cause instanceof MemoryFileRefused ? cause.message : null),
    );
  };

  return (
    <>
      {error ? <p role="alert" className="mb-4 text-body text-destructive">{error}</p> : null}
      {chatAvailable ? null : <p className="mb-4 max-w-[64ch] text-body text-muted-foreground">Memory needs the agent, and the agent has no language model to answer with right now. What’s kept here stays until it does.</p>}

      <section aria-labelledby="memory-choices" className="mb-8">
        <h2 id="memory-choices" className="mb-3 text-body font-semibold text-foreground">Memory</h2>
        <Card className="divide-y divide-hairline">
          <Row label="Remember across conversations" hint="The agent is told what fits your message from what’s kept below.">
            <Switch checked={preferences.memory} onCheckedChange={(checked) => save({ memory: checked })} aria-label="Remember across conversations" />
          </Row>
          <Row label="Add new memories as we talk" hint="Off, the agent uses what’s kept and writes nothing new.">
            <Switch checked={preferences.memory && preferences.makeMemories} disabled={!preferences.memory} onCheckedChange={(checked) => save({ makeMemories: checked })} aria-label="Add new memories as we talk" />
          </Row>
        </Card>
        <p className="mt-2 text-caption text-subtle-foreground">Memories are kept in this browser. They aren’t on your other devices.</p>
      </section>

      <section aria-labelledby="memory-kept">
        <div className="mb-3 flex min-h-8 items-center justify-between gap-4">
          <h2 id="memory-kept" className="text-body font-semibold text-foreground">
            Kept in this browser{kept.length > 0 ? <span className="ml-2 font-mono text-caption font-normal text-subtle-foreground">{kept.length}</span> : null}
          </h2>
          {Array.isArray(memories) && !adding ? (
            <Button size="sm" variant="ghost" onClick={() => { setOpen(null); setAdding(true); }}>
              <Plus aria-hidden />
              Add a memory
            </Button>
          ) : null}
        </div>

        {memories === null ? (
          <Card className="divide-y divide-hairline" aria-busy="true" aria-label="Reading what this browser keeps">
            {[72, 56, 64].map((width) => (
              <div key={width} className="flex min-h-[56px] flex-col justify-center gap-2 px-4 py-3">
                <span className="h-3.5 animate-pulse rounded-full bg-muted" style={{ width: `${width}%` }} />
                <span className="h-2.5 w-32 animate-pulse rounded-full bg-muted" />
              </div>
            ))}
          </Card>
        ) : memories === "unreadable" ? (
          <EmptyState icon={CloudOff} title="This browser wouldn’t open its memories" body="Nothing was changed. Private windows and some browser settings block the storage they are kept in." action={<Button onClick={() => void read()}>Try again</Button>} />
        ) : kept.length === 0 && !adding ? (
          <EmptyState icon={NotebookPen} title="Nothing remembered yet" body="As you talk with the agent, it will note what you like and what you’re working on." />
        ) : (
          <Card className="divide-y divide-hairline overflow-hidden">
            {adding ? <Editor initial="" saveLabel="Add" busy={busy} onCancel={() => setAdding(false)} onSave={(text) => void change(() => writeMemory(store, deviceAccount, text, { embedTexts }), "That memory wasn’t kept. Try again.")} /> : null}
            {kept.map((memory) => (
              <Line
                key={memory.key}
                memory={memory}
                open={open === memory.key}
                busy={busy}
                onToggle={() => { setAdding(false); setOpen(open === memory.key ? null : memory.key); }}
                onSave={(text) => void change(() => rewriteMemory(store, memory, text, { embedTexts }), "That change wasn’t kept. Try again.")}
                onDelete={() => void change(() => forgetMemory(store, memory), "That memory wasn’t deleted. Try again.")}
              />
            ))}
          </Card>
        )}

        {Array.isArray(memories) ? (
          <div className="mt-3 flex flex-wrap items-center gap-1">
            {kept.length > 0 ? <Button size="sm" variant="ghost" onClick={() => saveFile(exportName(), JSON.stringify(exportMemories(kept), null, 2))}>Export</Button> : null}
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => picker.current?.click()}>Import</Button>
            <input
              ref={picker}
              type="file"
              accept="application/json,.json"
              className="sr-only"
              // The Import button is the control. This is only the browser's way to ask for a file.
              tabIndex={-1}
              aria-hidden="true"
              onChange={(event) => {
                const file = event.target.files?.[0];
                // Cleared, so choosing the same file again is still a change.
                event.target.value = "";
                if (file) void openFile(file);
              }}
            />
            {imported ? <p role="status" className="px-2 text-caption text-muted-foreground">{imported}</p> : null}
            {kept.length > 0 ? <Button size="sm" variant="ghost" className="ml-auto" onClick={() => setConfirming(true)}>Delete all</Button> : null}
          </div>
        ) : null}
        {Array.isArray(memories) ? <p className="mt-2 text-caption text-subtle-foreground">An export is a file with these sentences in it. Import it in another browser to carry them there.</p> : null}
      </section>

      <Sheet open={confirming} onOpenChange={setConfirming} title={`Delete ${kept.length === 1 ? "this memory" : `all ${kept.length} memories`}?`} description="They are deleted from this browser and can’t be brought back. The agent starts again from nothing here.">
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setConfirming(false)}>Cancel</Button>
          <Button
            variant="destructive"
            className="flex-1"
            onClick={() => {
              setConfirming(false);
              void change(() => store.clear(deviceAccount), "Your memories weren’t deleted. Try again.");
            }}
          >
            Delete all
          </Button>
        </div>
      </Sheet>
    </>
  );
}
