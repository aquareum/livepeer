"use client";

import { useEffect, useState } from "react";

/** Copies text, and answers whether it did. A browser refuses on a page that isn't served over HTTPS, or where someone said no. */
export async function copyText(value: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    return false;
  }
}

/**
 * Copies text, and says for two seconds that it did. Where the browser refused, `refused` stays true: what it copies has
 * to be on screen then, to select by hand.
 */
export function useCopied(value: string): { copied: boolean; refused: boolean; copy: () => void } {
  const [at, setAt] = useState<number | null>(null);
  const [refused, setRefused] = useState(false);
  useEffect(() => {
    if (at === null) return;
    const timer = setTimeout(() => setAt(null), 2000);
    return () => clearTimeout(timer);
  }, [at]);
  return {
    copied: at !== null,
    refused,
    copy: () =>
      void copyText(value).then((done) => {
        setRefused(!done);
        if (done) setAt(Date.now());
      }),
  };
}
