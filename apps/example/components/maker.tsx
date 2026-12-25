"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type FormEvent } from "react";

import { followPicture, makePicture, type Outcome } from "@/app/actions";
import type { Making, Quote } from "@/lib/livepeer";

const LOOK_AGAIN_MS = 1500;
const UNREACHABLE = "Couldn’t reach Livepeer. Press the button to try again; it won’t be charged twice.";

const amount = ({ usd, credits, approximate }: Quote) => `${approximate ? "about " : ""}${usd ? `$${usd}` : `${credits} ${credits === 1 ? "credit" : "credits"}`}`;

/** Asks for a picture and follows it until it is in the library. */
export function Maker({ price, open }: { price: Quote | null; open: Making | null }) {
  const router = useRouter();
  const [prompt, setPrompt] = useState("");
  const [making, setMaking] = useState(open);
  const [sending, setSending] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  // One name per thing asked for. A try whose answer was lost is sent again under the same one.
  const attempt = useRef<{ prompt: string; ref: string } | null>(null);

  const id = making?.id;
  useEffect(() => {
    if (!id) return;
    let timer: ReturnType<typeof setTimeout>;
    let left = false;
    const look = async () => {
      const outcome = await followPicture(id).catch(() => null);
      if (left) return;
      if (outcome && take(outcome)) return;
      timer = setTimeout(look, LOOK_AGAIN_MS);
    };
    /** Whether there is nothing more to follow. */
    const take = (outcome: Outcome): boolean => {
      if ("refused" in outcome) setRefused(outcome.refused);
      else if (outcome.making.state === "failed") setRefused(outcome.making.failure ?? "That picture couldn’t be made.");
      else if (outcome.making.state !== "succeeded") return false;
      setMaking(null);
      router.refresh();
      return true;
    };
    timer = setTimeout(look, LOOK_AGAIN_MS);
    return () => {
      left = true;
      clearTimeout(timer);
    };
  }, [id, router]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const asked = prompt.trim();
    if (!asked || sending || making) return;
    if (attempt.current?.prompt !== asked) attempt.current = { prompt: asked, ref: crypto.randomUUID() };
    setSending(true);
    setRefused(null);
    try {
      const outcome = await makePicture(asked, attempt.current.ref);
      attempt.current = null;
      if ("refused" in outcome) {
        setRefused(outcome.refused);
        if (outcome.signedOut) router.refresh();
      } else {
        setMaking(outcome.making);
        setPrompt("");
      }
    } catch {
      setRefused(UNREACHABLE);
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
        <p role="status" className={refused ? "notice" : "quiet"}>
          {making ? `Making “${making.prompt}”` : (refused ?? (price ? `Costs ${amount(price)}` : "Nothing here can make a picture right now."))}
        </p>
        <button type="submit" className="primary" disabled={busy || !price || prompt.trim() === ""}>{busy ? "Making…" : "Make picture"}</button>
      </div>
    </form>
  );
}
