import { ConsoleBody } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ApiExamples } from "@/components/api-view";

export const metadata: Metadata = { title: "Examples" };

export default function Page() {
  return <ConsoleBody><ApiExamples /></ConsoleBody>;
}
