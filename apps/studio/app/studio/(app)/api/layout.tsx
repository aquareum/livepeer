import { ApiViewProvider } from "@livepeer/user-app";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

import { instance } from "@/lib/api";

/** Keys, the playground and the models. They exist while the instance serves something to call. */
export default async function ApiLayout({ children }: { children: ReactNode }) {
  const { surfaces } = await instance();
  if (!surfaces.api && !surfaces.mcp) notFound();
  return <ApiViewProvider base="/studio/api">{children}</ApiViewProvider>;
}
