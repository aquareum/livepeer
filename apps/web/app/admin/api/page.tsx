import { ConsoleBody } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ApiOverview } from "@/components/api-view";

export const metadata: Metadata = { title: "API" };

export default function Page() {
  return <ConsoleBody><ApiOverview /></ConsoleBody>;
}
