"use client";

import { cn, useCopied } from "@livepeer/ui";
import { Check, Copy } from "lucide-react";
import { useEffect } from "react";

/** Copies `text`, and says so for a moment. `what` names it to a screen reader where "Copy" alone isn't enough. */
export function CopyButton({ text, what, onCopied, className }: { text: string; what?: string; /** Once it really is on the clipboard. */ onCopied?: (() => void) | undefined; className?: string }) {
  const { copied, copy } = useCopied(text);
  useEffect(() => {
    if (copied) onCopied?.();
  }, [copied, onCopied]);
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? "Copied" : what ? `Copy ${what}` : "Copy"}
      className={cn("inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-[background-color,color,transform] duration-200 hover:bg-hover hover:text-foreground active:scale-[0.92]", className)}
    >
      {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
    </button>
  );
}

/** Something to copy. `fold` shows a long line whole instead of scrolling it: words as words, or a command as code. */
export function CodeBlock({ code, label, fold, onCopied, className }: { code: string; label?: string; onCopied?: (() => void) | undefined; fold?: "words" | "code"; className?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-media border border-hairline bg-muted", className)}>
      {label ? <p className="border-b border-hairline px-4 py-2 font-mono text-[11px] text-subtle-foreground">{label}</p> : null}
      <pre className={cn("py-3.5 pl-4 pr-12 text-foreground", fold ? "whitespace-pre-wrap [overflow-wrap:anywhere]" : "overflow-x-auto", fold === "words" ? "font-sans text-body" : "font-mono text-[12.5px] leading-5")}><code className="font-[inherit]">{code}</code></pre>
      <CopyButton text={code} onCopied={onCopied} className="absolute right-2 top-2 bg-muted" />
    </div>
  );
}
