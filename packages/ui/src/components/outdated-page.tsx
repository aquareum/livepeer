"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { watchOutdated } from "../lib/outdated";
import { Button } from "./button";

/**
 * Says to reload when the site was updated while the page was open. It sits at the top, over an open tray, whose
 * own words can only say to try again.
 */
export function OutdatedPage() {
  const [outdated, setOutdated] = useState(false);
  useEffect(() => watchOutdated(window, () => setOutdated(true)), []);
  if (!outdated) return null;
  return createPortal(
    <div className="pointer-events-none fixed inset-x-0 top-[calc(env(safe-area-inset-top)+16px)] z-50 flex justify-center px-4">
      <div role="alert" className="pointer-events-auto flex max-w-[480px] items-center gap-4 rounded-card border border-hairline bg-popover py-3 pl-4 pr-3 text-body text-popover-foreground shadow-float">
        <p>This site was updated while the page was open. Reload the page, then try again.</p>
        <Button size="sm" onClick={() => window.location.reload()}>Reload</Button>
      </div>
    </div>,
    document.body,
  );
}
