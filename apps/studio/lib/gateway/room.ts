import type { InstanceDescription } from "@livepeer/api-client/types";
import { cache } from "react";

import { addresses } from "../addresses";
import { keptGateways, signedInAt } from "./browser";
import { nameless, type KeptGateway } from "./kept";
import { described } from "./look";

/** What the shell shows of the gateways this browser knows. */
export interface GatewayRoom {
  current: KeptGateway;
  others: Array<KeptGateway & { signedIn: boolean }>;
}

/** Null in a Studio that has one instance. */
export const gatewayRoom = cache(async (about: InstanceDescription): Promise<GatewayRoom | null> => {
  const at = await addresses();
  if (!at.chosen) return null;
  const used = (await keptGateways())?.used ?? [];
  const others = used.filter(({ url }) => url !== at.instance);
  const signedIn = await signedInAt(others.map(({ url }) => url));
  return { current: described(at, about) ?? used.find(({ url }) => url === at.instance) ?? nameless(at.instance), others: others.map((one) => ({ ...one, signedIn: signedIn.has(one.url) })) };
});
