"use client";

import { Button } from "@livepeer/ui";

import { Alone } from "@/components/alone";

export default function Failed({ reset }: { reset: () => void }) {
  return (
    <Alone title="Studio didn’t load" body="Everything you made is safe. Try again in a moment.">
      <Button variant="primary" size="lg" onClick={reset}>Try again</Button>
    </Alone>
  );
}
