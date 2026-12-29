"use client";

import { Button } from "@livepeer/ui";
import { useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";

import { Alone } from "@/components/alone";
import { GatewayGone } from "@/components/gateway/gone";
import { gatewayGoneAction } from "@/lib/gateway/actions";
import type { KeptGateway } from "@/lib/gateway/kept";

export default function Failed({ reset }: { reset: () => void }) {
  const router = useRouter();
  // Undefined until it is known whether the gateway is what failed.
  const [gone, setGone] = useState<KeptGateway | null | undefined>(undefined);
  useEffect(() => {
    void gatewayGoneAction().then(setGone, () => setGone(null));
  }, []);
  const again = () =>
    startTransition(() => {
      router.refresh();
      reset();
    });
  if (gone === undefined) return null;
  if (gone) return <GatewayGone gateway={gone} onBack={again} />;
  return (
    <Alone title="Studio didn’t load" body="Everything you made is safe. Try again in a moment.">
      <Button variant="primary" size="lg" onClick={again}>Try again</Button>
    </Alone>
  );
}
