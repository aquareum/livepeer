"use client";

import { Button, Popover, PopoverAnchor, PopoverContent, Tooltip } from "@livepeer/ui";
import { Download, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState } from "react";

/** The name a file was sent with. */
const nameIn = (response: Response): string => /filename="([^"]+)"/.exec(response.headers.get("Content-Disposition") ?? "")?.[1] ?? "download.csv";

/**
 * Saves a page's records as a spreadsheet. The whole file is read before any of it is saved, so one that couldn't be
 * finished is never kept looking as if it had been. Its times are by the reader's own clock.
 */
export function DownloadButton({ href, what, label }: { href: string; /** What is in it, after "Download": "these jobs". */ what: string; /** What it says where "Download" alone could be any of several files. It stays on a phone too. */ label?: string }) {
  const [state, setState] = useState<"ready" | "reading" | "failed">("ready");
  const reading = useRef<AbortController | null>(null);
  // Whoever leaves the page has stopped waiting for it.
  useEffect(() => () => reading.current?.abort(), []);

  const save = async () => {
    if (state === "reading") return;
    const asked = new AbortController();
    reading.current = asked;
    setState("reading");
    try {
      // Signed out in the meantime, this is sent to the sign-in page, which isn't the file.
      const response = await fetch(`${href}${href.includes("?") ? "&" : "?"}zone=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone)}`, { redirect: "error", signal: asked.signal });
      if (!response.ok) throw new Error(`The file couldn't be read (${response.status})`);
      const url = URL.createObjectURL(await response.blob());
      Object.assign(document.createElement("a"), { href: url, download: nameIn(response) }).click();
      // Safari is still reading it when the press returns.
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
      setState("ready");
    } catch {
      if (!asked.signal.aborted) setState("failed");
    }
  };

  const busy = state === "reading";
  const Icon = busy ? LoaderCircle : Download;
  return (
    <Popover open={state === "failed"} onOpenChange={(open) => !open && setState("ready")}>
      <Tooltip content={`Download ${what} as a spreadsheet`}>
        <PopoverAnchor asChild>
          <Button size="sm" aria-disabled={busy} aria-label={`Download ${what} as a spreadsheet`} className={label ? undefined : "max-lg:w-8 max-lg:px-0"} onClick={() => void save()}>
            <Icon aria-hidden className={busy ? "animate-spin motion-reduce:animate-none" : undefined} strokeWidth={1.75} />
            <span className={label ? undefined : "max-lg:hidden"}>{label ?? "Download"}</span>
          </Button>
        </PopoverAnchor>
      </Tooltip>
      <span role="status" className="sr-only">{busy ? "Getting your spreadsheet" : ""}</span>
      <PopoverContent role="alert" align="end" className="max-w-[280px] px-3 py-2 text-[13px] leading-[18px]">The spreadsheet couldn’t be finished, so nothing was saved. Try again in a moment.</PopoverContent>
    </Popover>
  );
}
