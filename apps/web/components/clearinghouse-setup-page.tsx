"use client";

import { ClearinghouseSetupView, type ClearinghouseProgress, type ClearinghouseSetupViewProps } from "@livepeer/console";
import { useCallback } from "react";

/** The setup page, told how to follow the command and where to go when it is done. `path` is its own address. */
export function ClearinghouseSetupPage({ path, back, ...props }: Omit<ClearinghouseSetupViewProps, "read" | "finished"> & { path: string }) {
  const read = useCallback(async () => {
    const response = await fetch(`${path}/progress`, { cache: "no-store" });
    if (!response.ok) throw new Error("The instance didn't answer");
    return (await response.json()) as ClearinghouseProgress;
  }, [path]);
  // A whole new page and not a move within this one: the instance has restarted since it was opened, on the network.
  const finished = useCallback(() => window.location.assign(`${back}?clearinghouse=connected`), [back]);
  return <ClearinghouseSetupView {...props} back={back} read={read} finished={finished} />;
}
