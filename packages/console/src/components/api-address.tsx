"use client";

import { cn, useCopied } from "@livepeer/ui";
import { Check, Copy } from "lucide-react";

/**
 * Where calls to the instance go, in a page's bar. A press anywhere on it copies the whole address. A browser that
 * refuses to copy gets the address in full, to select by hand.
 */
export function ApiAddress({ address }: { address: string }) {
  const { copied, refused, copy } = useCopied(address);
  return (
    <div data-wide className="relative flex h-8 min-w-0 items-center gap-2 rounded-full border border-hairline pl-3 pr-2.5 text-[12px] transition-colors duration-200 focus-within:ring-1 focus-within:ring-ring hover:bg-hover max-md:h-10 max-md:pl-4 max-md:pr-3.5" title={address}>
      <span className="shrink-0 text-muted-foreground md:@max-3xl/page:hidden">API address</span>
      <code className={cn("min-w-0 flex-1 select-all truncate font-mono", !refused && "md:@max-3xl/page:max-w-[26ch]")}>{refused ? address : address.replace(/^https?:\/\//, "")}</code>
      <button type="button" onClick={copy} aria-label={copied ? "Copied" : "Copy the API address"} className={cn("shrink-0 outline-none", !refused && "after:absolute after:inset-0 after:cursor-pointer after:rounded-full")}>
        {copied ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5 text-muted-foreground" />}
      </button>
    </div>
  );
}
