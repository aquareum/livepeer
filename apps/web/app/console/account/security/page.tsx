import type { Metadata } from "next";

import { SecurityPage } from "@/components/security-page";

export const metadata: Metadata = { title: "Security" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return <SecurityPage at="/console/account/security" search={await searchParams} />;
}
