import { ApiAddress, ConsolePage, TrustedApps } from "@livepeer/console";
import type { Metadata } from "next";

import { ApiKeysAndCode } from "@/components/api-view";
import { trustedApps } from "@/lib/agents/trusted";
import { getSession } from "@/lib/auth/session";
import { instance } from "@/lib/instance";
import { stopTrustingAppAction, trustAppAction } from "@/lib/operator/actions";
import { operatorRoleOf } from "@/lib/operator/client";
import { origin } from "@/lib/origin";

export const metadata: Metadata = { title: "API" };

/** Keys and how to call this instance with one, and the apps its team trusts. It exists while the API or the MCP server is on. */
export default async function Page() {
  const [{ surfaces }, session] = await Promise.all([instance(), getSession()]);
  // Signing in to an app needs both: the API is what it calls, and the approval page comes with the MCP server.
  const apps = session && surfaces.api && surfaces.mcp && (await operatorRoleOf(session)) ? await trustedApps().list() : null;
  return (
    <ConsolePage
      title="API"
      description={surfaces.api ? "Your app sends its requests to the API address, with a key. It also works as the base URL in apps made for OpenAI." : undefined}
      actions={surfaces.api ? <ApiAddress address={`${await origin()}/api/v1`} /> : null}
    >
      <ApiKeysAndCode everyone />
      {apps ? <TrustedApps apps={apps} add={trustAppAction} remove={stopTrustingAppAction} /> : null}
    </ConsolePage>
  );
}
