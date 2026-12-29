"use client";

import { cn } from "@livepeer/ui";
import { useState } from "react";

export interface GatewayLook {
  name: string;
  symbol: string | null;
  tint: boolean;
  color: string | null;
}

/** A gateway's mark on a tile of its own colour, or the first letter of its name. */
export function GatewayMark({ gateway: { name, symbol, tint, color }, className }: { gateway: GatewayLook; className?: string }) {
  const [missing, setMissing] = useState(false);
  return (
    <span aria-hidden style={color ? { backgroundColor: color } : undefined} className={cn("inline-flex size-9 shrink-0 items-center justify-center rounded-[11px] bg-secondary text-body font-semibold text-secondary-foreground ring-1 ring-hairline", color && "text-white", className)}>
      {symbol && !missing ? (
        // A one-colour mark is turned black or white here. The usual mask isn't let into another site's file.
        // eslint-disable-next-line @next/next/no-img-element -- a small vector mark from the gateway itself
        <img src={symbol} alt="" onError={() => setMissing(true)} className={cn("h-[52%] w-auto max-w-[64%] object-contain", tint && (color ? "brightness-0 invert" : "brightness-0 dark:invert"))} />
      ) : (
        Array.from(name.trim())[0]?.toUpperCase()
      )}
    </span>
  );
}
