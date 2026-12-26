"use client";

import { Button } from "@livepeer/ui";
import { Check, Copy } from "lucide-react";
import { useState } from "react";

/** Something to copy, with its own button. */
export function Copyable({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    await navigator.clipboard.writeText(value);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };
  return (
    <div>
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <span className="text-caption font-medium">{label}</span>
        <Button size="sm" variant="ghost" aria-label={`Copy: ${label}`} onClick={() => void copy()}>{copied ? <Check /> : <Copy />}{copied ? "Copied" : "Copy"}</Button>
      </div>
      <p className="break-all rounded-field bg-muted px-3 py-2.5 font-mono text-[12px]">{value}</p>
    </div>
  );
}
