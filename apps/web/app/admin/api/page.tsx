import { ConsolePage } from "@livepeer/operator-console";
import { describeService } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ApiKeysAndCode } from "@/components/api-view";
import { instance } from "@/lib/instance";

export const metadata: Metadata = { title: "API" };

/** Keys and how to call this instance with one. It exists while the API or the MCP server is on. */
export default async function Page() {
  const { surfaces } = await instance();
  return <ConsolePage title="API" description={describeService(surfaces)}><ApiKeysAndCode everyone /></ConsolePage>;
}
