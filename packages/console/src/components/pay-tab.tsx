import { Button } from "@livepeer/ui";
import { ArrowUpRight } from "lucide-react";

/** Someone finishes paying in the new tab, or their browser didn't open one and they open it themselves. */
export type PayTab = "opened" | "blocked";

/**
 * Opens a tab to pay in. A browser allows it only while a press is being handled, and the page's address comes from the
 * server after that, so the tab is opened first and told where to go.
 */
export function openPayTab(): { go: (url: string) => PayTab; close: () => void } {
  const tab = window.open("", "_blank");
  // The page there gets no hold on this one.
  if (tab) tab.opener = null;
  return {
    go: (url) => {
      if (!tab || tab.closed) return "blocked";
      tab.location.replace(new URL(url, window.location.href).href);
      return "opened";
    },
    close: () => tab?.close(),
  };
}

/** Said before anyone starts: what a card costs, and who can't use one. */
export const CARD_NOTE = "A card costs a little more, shown before you pay. Not sold in New York yet.";

export const PAY_WORDS = {
  opened: { title: "Finish paying in the new tab", about: "Your ETH goes to your own wallet, and this page moves on by itself." },
  blocked: { title: "Open the page to pay", about: "Your browser didn\u2019t open it for you. Your ETH goes to your own wallet, and this page moves on by itself." },
} as const;

/** Back to the page to pay on, or to sending ETH. */
export function PayActions({ tab, url, sendInstead }: { tab: PayTab; url: string; sendInstead: () => void }) {
  return (
    <div className="grid w-full grid-cols-2 gap-2">
      <Button variant={tab === "blocked" ? "primary" : "outline"} asChild><a href={url} target="_blank" rel="noopener">{tab === "blocked" ? "Open it" : "Open it again"}<ArrowUpRight /></a></Button>
      <Button variant="outline" onClick={sendInstead}>Send ETH instead</Button>
    </div>
  );
}
