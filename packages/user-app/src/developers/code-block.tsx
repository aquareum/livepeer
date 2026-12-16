"use client";

import { cn } from "@livepeer/ui";
import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** Something to copy. `fold` shows a long line whole instead of scrolling it: words as words, or a command as code. */
export function CodeBlock({ code, label, fold, className }: { code: string; label?: string; fold?: "words" | "code"; className?: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className={cn("relative overflow-hidden rounded-media border border-hairline bg-muted", className)}>
      {label ? <p className="border-b border-hairline px-4 py-2 font-mono text-[11px] text-subtle-foreground">{label}</p> : null}
      <pre className={cn("py-3.5 pl-4 pr-12 text-foreground", fold ? "whitespace-pre-wrap [overflow-wrap:anywhere]" : "overflow-x-auto", fold === "words" ? "font-sans text-body" : "font-mono text-[12.5px] leading-5")}><code className="font-[inherit]">{code}</code></pre>
      <button
        type="button"
        onClick={copy}
        aria-label={copied ? "Copied" : "Copy"}
        className="absolute right-2 top-2 inline-flex size-8 items-center justify-center rounded-full bg-muted text-muted-foreground transition-[background-color,color,transform] duration-200 hover:bg-hover hover:text-foreground active:scale-[0.92]"
      >
        {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
      </button>
    </div>
  );
}
