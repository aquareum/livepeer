import { ConsoleBody } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ApiPlayground } from "@/components/api-view";

export const metadata: Metadata = { title: "Playground" };

export default function Page() {
  return <ConsoleBody><ApiPlayground /></ConsoleBody>;
}
