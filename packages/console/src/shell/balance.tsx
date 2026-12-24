"use client";

import type { SpendStanding } from "@livepeer/api-client";
import { cn, Tooltip } from "@livepeer/ui";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";

import { usd } from "../components/format";
import { spendLasts, spendName } from "../components/spend-state";

/** How old the figure may get before going to another page asks for it again. */
const FRESH_MS = 60_000;

const BalanceReport = createContext<(standing: SpendStanding) => void>(() => undefined);

/**
 * What the instance has left, for the sidebar. The frame stays while pages change, so it is asked for here and
 * not with the page; one that reads it itself reports it, and the two never disagree.
 */
export function useBalance(pathname: string, read: (() => Promise<SpendStanding | null>) | null): { standing: SpendStanding | null; report: (standing: SpendStanding) => void } {
  const [standing, setStanding] = useState<SpendStanding | null>(null);
  const at = useRef(0);
  const report = useCallback((now: SpendStanding) => {
    at.current = Date.now();
    setStanding(now);
  }, []);
  useEffect(() => {
    if (!read || Date.now() - at.current < FRESH_MS) return;
    const asked = Date.now();
    at.current = asked;
    read().then(
      // A page may have reported a newer one in the meantime.
      (now) => { if (now && at.current === asked) setStanding(now); },
      // Left as it was, and asked for again at the next page.
      () => { if (at.current === asked) at.current = 0; },
    );
  }, [pathname, read]);
  return { standing: read ? standing : null, report };
}

export function BalanceProvider({ report, children }: { report: (standing: SpendStanding) => void; children: ReactNode }) {
  return <BalanceReport.Provider value={report}>{children}</BalanceReport.Provider>;
}

/** Put on a page that has read what is left, so the sidebar says the same. It draws nothing. */
export function BalanceNow({ standing }: { standing: SpendStanding | null }) {
  const report = useContext(BalanceReport);
  useEffect(() => {
    if (standing) report(standing);
  }, [report, standing]);
  return null;
}

/** What is left, at the end of Funding's entry: grey, amber once it runs low, and red at nothing. Nothing until something has been put in. */
export function Balance({ standing }: { standing: SpendStanding | null }) {
  if (!standing || standing.funded_usd === 0) return null;
  const { left_usd: left, state } = standing;
  const lasts = spendLasts(standing);
  const says = [state === "active" ? null : spendName(state), lasts].filter((part) => part !== null).join(", ");
  const figure = (
    <span className={cn("shrink-0 font-mono text-[11px] font-normal tabular-nums", state === "active" ? "text-subtle-foreground" : state === "at_risk" ? "text-caution" : "text-destructive")}>
      {/* Cents stop mattering in the thousands, and the row is narrow. */}
      <span className="sr-only">, </span>{left >= 1000 ? usd(Math.floor(left), 0) : usd(left)}<span className="sr-only"> left{says ? `, ${says}` : ""}</span>
    </span>
  );
  return says ? <Tooltip side="right" content={says}>{figure}</Tooltip> : figure;
}
