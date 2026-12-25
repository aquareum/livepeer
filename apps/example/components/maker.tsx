"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";

import { followPicture, makePicture } from "@/app/actions";

const LOOK_AGAIN_MS = 2500;

interface Open {
  id: string;
  title: string;
}

/** Asks for a picture and follows it until it is in the album. */
export function Maker({ open }: { open: Open | null }) {
  const [prompt, setPrompt] = useState("");
  const [making, setMaking] = useState(open);
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // One name per thing asked for. A try whose answer was lost is sent again under the same one, and isn't paid for twice.
  const attempt = useRef<{ prompt: string; ref: string } | null>(null);

  const id = making?.id;
  useEffect(() => {
    if (!id) return;
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const look = async () => {
      const outcome = await followPicture(id).catch(() => null);
      if (left) return;
      if (!outcome || ("state" in outcome && outcome.state === "making")) {
        timer = setTimeout(look, LOOK_AGAIN_MS);
        return;
      }
      if ("problem" in outcome) setProblem(outcome.problem);
      setMaking(null);
    };
    timer = setTimeout(look, LOOK_AGAIN_MS);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [id]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const asked = prompt.trim();
    if (!asked || sending || making) return;
    if (attempt.current?.prompt !== asked) attempt.current = { prompt: asked, ref: crypto.randomUUID() };
    setSending(true);
    setProblem(null);
    try {
      const outcome = await makePicture(asked, attempt.current.ref);
      if ("problem" in outcome) return setProblem(outcome.problem);
      attempt.current = null;
      setMaking({ id: outcome.id, title: asked });
      setPrompt("");
    } catch {
      setProblem("That didn’t go through. Check your connection and try again.");
    } finally {
      setSending(false);
    }
  };

  const busy = sending || making !== null;
  return (
    <form className="composer" onSubmit={send}>
      <label htmlFor="prompt">What’s on the postcard?</label>
      <textarea id="prompt" rows={2} maxLength={1500} value={prompt} onChange={(event) => setPrompt(event.target.value)} placeholder="A stone harbour at first light, boats still at anchor" />
      <div className="row">
        <p role="status" className={problem ? "notice" : "quiet"}>{making ? `Making “${making.title}”` : (problem ?? "")}</p>
        <button type="submit" className="primary" disabled={busy || prompt.trim() === ""}>{busy ? "Making…" : "Make postcard"}</button>
      </div>
    </form>
  );
}
