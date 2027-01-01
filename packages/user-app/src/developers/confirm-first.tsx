"use client";

import { Button, Sheet } from "@livepeer/ui";

/** What someone is confirming for: a new key, or the id of one to replace. */
export type KeyErrand = "new" | (string & {});

export interface Confirming {
  /** Whether they have confirmed lately enough to go straight on. */
  holds: () => boolean;
  /** Sends them to confirm. They come back to this page, with `resume` saying what for. */
  start: (errand: KeyErrand) => void;
  resume: KeyErrand | null;
}

/** Asks someone to confirm it is them before a key is made, and says why. */
export function ConfirmFirst({ errand, confirming, close }: { errand: KeyErrand | null; confirming: Confirming; close: () => void }) {
  return (
    <Sheet open={errand !== null} onOpenChange={(open) => !open && close()} title="Confirm it’s you" description="A key can spend from your account, so you’re asked to sign in once more before you get one. Then you’ll come straight back here.">
      <div className="mt-2 flex gap-2">
        <Button className="flex-1" onClick={close}>Cancel</Button>
        <Button
          variant="primary"
          className="flex-1"
          onClick={() => {
            if (errand !== null) confirming.start(errand);
            close();
          }}
        >
          Continue
        </Button>
      </div>
    </Sheet>
  );
}
