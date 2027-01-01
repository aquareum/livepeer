"use client";

import { Button, Sheet } from "@livepeer/ui";
import { useEffect, useState } from "react";

import "@/lib/desktop";

/** In the desktop app, while someone signs in with their browser. The app opens the next page itself once they have. */
export function InBrowser() {
  const [waiting, setWaiting] = useState(false);
  useEffect(() => window.livepeerStudio?.onSigningIn(() => setWaiting(true)), []);
  const cancel = () => {
    window.livepeerStudio?.cancel();
    // The page behind was left opening, and is asked for again as it was.
    window.location.reload();
  };
  return (
    <Sheet open={waiting} onOpenChange={(open) => !open && cancel()} title="Finish in your browser" description="Sign in on the page that just opened. You’ll be brought back here.">
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={() => window.livepeerStudio?.openAgain()}>Open it again</Button>
        <Button variant="secondary" onClick={cancel}>Cancel</Button>
      </div>
    </Sheet>
  );
}
