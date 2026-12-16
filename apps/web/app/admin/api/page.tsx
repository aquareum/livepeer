import { ConsolePage } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ApiKeysAndCode } from "@/components/api-view";

export const metadata: Metadata = { title: "API" };

/** Keys and how to call this instance with one. It exists while the API or the MCP server is on. */
export default function Page() {
  return <ConsolePage title="API"><ApiKeysAndCode everyone /></ConsolePage>;
}
