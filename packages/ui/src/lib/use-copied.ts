"use client";

import { useEffect, useState } from "react";

/** Copies text, and says for two seconds that it did. */
export function useCopied(value: string): { copied: boolean; copy: () => void } {
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    if (at === null) return;
    const timer = setTimeout(() => setAt(null), 2000);
    return () => clearTimeout(timer);
  }, [at]);
  return {
    copied: at !== null,
    // A browser refuses this on a page that isn't served over HTTPS. What it copies is on screen to select by hand.
    copy: () => void navigator.clipboard?.writeText(value).then(() => setAt(Date.now()), () => {}),
  };
}
