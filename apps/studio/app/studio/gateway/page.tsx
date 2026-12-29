import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";

import { GatewayDoor } from "@/components/gateway/door";
import { anyGateway, startingGateway } from "@/lib/env";
import { keptGateways, look, signedInAt } from "@/lib/gateway/browser";
import type { GatewayNotice } from "@/lib/paths";
import { turnedAwayFrom } from "@/lib/session";

export const metadata: Metadata = { title: "Choose a gateway" };

type Props = { searchParams: Promise<Record<"to" | "notice" | "new", string | string[] | undefined>> };

/** Where someone says which gateway to use: an address, an invitation, or one they have used before (`docs/any-gateway.md`). */
export default async function GatewayPage({ searchParams }: Props) {
  // Before the setting is looked at, so the page isn't settled when Studio is built, where nothing is set.
  const { to, notice, new: another } = await searchParams;
  if (!anyGateway()) notFound();
  const kept = await keptGateways();
  const used = kept?.used ?? [];
  const signedIn = await signedInAt(used.map(({ url }) => url));
  const why: GatewayNotice | null = notice === "invitation" || notice === "not-allowed" ? notice : null;
  // Only the one that has just turned them away is asked without a press, so a link can't have this server call an address.
  const from = why ? turnedAwayFrom(await cookies()) : null;
  const back = from !== null && from === to ? await look(from).catch(() => null) : null;
  return (
    <GatewayDoor
      used={used.map((one) => ({ ...one, signedIn: signedIn.has(one.url) }))}
      current={kept?.current ?? null}
      start={startingGateway() !== null}
      typed={typeof to === "string" ? to.replace(/^https:\/\//, "") : ""}
      adding={another !== undefined || typeof to === "string"}
      back={why && back && "found" in back ? { why, found: back.found } : null}
    />
  );
}
