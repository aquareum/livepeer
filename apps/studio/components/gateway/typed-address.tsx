"use client";

import { cn, useCopied } from "@livepeer/ui";
import { useState, type FormEvent } from "react";

import { findGatewayAction } from "@/lib/gateway/actions";
import type { FoundGateway } from "@/lib/gateway/look";
import { NOT_FOUND } from "@/lib/gateway/words";

import { Breath } from "./ways-in";

type Problem = { kind: "none" | "old" } | { kind: "here"; url: string } | { kind: "not-allowed"; found: FoundGateway };

/** An address or an invite link, inside the sign-in window. One that answers goes on to its ways in. */
export function TypedAddress({ onFound, onBack }: { onFound: (found: FoundGateway, invitation: string | null) => void; onBack: () => void }) {
  const [address, setAddress] = useState("");
  const [problem, setProblem] = useState<Problem | null>(null);
  const [looking, setLooking] = useState(false);
  const link = problem?.kind === "not-allowed" ? `${problem.found.url}/connect/studio` : "";
  const { copied, copy } = useCopied(link);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (problem?.kind === "here") return window.location.assign(`${problem.url}/studio`);
    if (problem?.kind === "not-allowed") return copy();
    if (!address.trim()) return;
    setLooking(true);
    setProblem(null);
    const answer = await findGatewayAction(address).catch(() => ({ problem: "none" as const }));
    setLooking(false);
    if ("here" in answer) return setProblem({ kind: "here", url: answer.here });
    if ("problem" in answer) return setProblem({ kind: answer.problem });
    if (!answer.found.allowed) return setProblem({ kind: "not-allowed", found: answer.found });
    onFound(answer.found, answer.invitation);
  };

  return (
    <form onSubmit={(event) => void submit(event)} className="animate-[fade-in_200ms_ease-out]">
      <input
        value={address}
        onChange={(event) => {
          setAddress(event.target.value);
          setProblem(null);
        }}
        aria-label="Gateway address or invite link"
        aria-invalid={problem?.kind === "none"}
        aria-describedby="address-problem"
        placeholder="video.example.com"
        inputMode="url"
        autoCapitalize="off"
        autoComplete="off"
        spellCheck={false}
        autoFocus
        className="h-12 w-full rounded-full border border-hairline bg-foreground/[0.06] px-5 text-[16px] outline-none transition-colors placeholder:text-subtle-foreground focus:border-foreground/30"
      />
      <p id="address-problem" role="status" className={cn("px-2 text-[13px] leading-[18px] text-muted-foreground", problem && "py-3", (problem?.kind === "none" || problem?.kind === "old") && "text-destructive")}>
        {problem?.kind === "not-allowed" ? `${problem.found.name} hasn’t allowed this Studio yet. Send whoever runs it a link to do that.` : problem ? NOT_FOUND[problem.kind] : null}
      </p>
      <button type="submit" disabled={looking} aria-busy={looking} className={cn("relative inline-flex h-12 w-full items-center justify-center overflow-hidden rounded-full bg-primary text-[15px] font-medium text-primary-foreground transition-[background-color,scale] duration-200 ease-out-expo hover:bg-primary/88 active:scale-[0.97]", !problem && "mt-2")}>
        {looking ? "Looking" : problem?.kind === "here" ? "Open it" : problem?.kind === "not-allowed" ? (copied ? "Copied" : "Copy link") : "Continue"}
        {looking ? <Breath /> : null}
      </button>
      <button type="button" onClick={onBack} className="mt-2 flex h-11 items-center text-[13px] text-muted-foreground transition-colors hover:text-foreground">Back</button>
    </form>
  );
}
