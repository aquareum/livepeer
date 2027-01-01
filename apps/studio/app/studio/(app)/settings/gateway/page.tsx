import { SettingsLayout } from "@livepeer/user-app";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { GatewaySettings } from "@/components/gateway/settings";
import { instance } from "@/lib/api";
import { gatewayRoom } from "@/lib/gateway/room";

export const metadata: Metadata = { title: "Gateway" };

/** Only where people choose their own (`docs/any-gateway.md`). */
export default async function GatewaySettingsPage() {
  const room = await gatewayRoom(await instance());
  if (!room) notFound();
  return (
    <SettingsLayout current="/settings/gateway">
      <GatewaySettings room={room} />
    </SettingsLayout>
  );
}
