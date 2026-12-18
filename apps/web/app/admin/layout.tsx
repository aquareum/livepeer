import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AdminFrame } from "@/components/admin-frame";
import { instance } from "@/lib/instance";

/** "Acme Console": the console is named after the instance it runs. */
export async function generateMetadata(): Promise<Metadata> {
  const title = `${(await instance()).name} Console`;
  return { title: { absolute: title, template: `%s · ${title}` } };
}
export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminFrame>{children}</AdminFrame>;
}
