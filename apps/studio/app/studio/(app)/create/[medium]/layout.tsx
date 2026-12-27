import { isMedium } from "@livepeer/user-app";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";

/** Checked before the outline of the page is sent, after which an address that isn't there couldn't be answered with a 404. */
export default async function CreateLayout({ params, children }: { params: Promise<{ medium: string }>; children: ReactNode }) {
  const { medium } = await params;
  if (medium !== "live" && !isMedium(medium)) notFound();
  return children;
}
