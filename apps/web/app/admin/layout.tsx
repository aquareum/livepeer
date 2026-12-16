import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { AdminFrame } from "@/components/admin-frame";
import { instance } from "@/lib/instance";

/** "Acme admin": the admin is named after the instance it runs. */
export async function generateMetadata(): Promise<Metadata> {
  const title = `${(await instance()).name} admin`;
  return { title: { absolute: title, template: `%s · ${title}` } };
}

/** The admin's frame is dark in both themes, so a phone's browser bar is too. */
export const viewport: Viewport = { themeColor: "#0a0a0a" };

export const dynamic = "force-dynamic";

export default function AdminLayout({ children }: { children: ReactNode }) {
  return <AdminFrame>{children}</AdminFrame>;
}
