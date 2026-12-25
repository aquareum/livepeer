import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { Header } from "@/components/header";
import { Library } from "@/components/library";
import { accessToken, instance, library, me, signedOut } from "@/lib/api";
import { instanceUrl } from "@/lib/env";

export const metadata: Metadata = { title: "Library" };
export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  if (!(await accessToken())) redirect("/sign-in");
  const read = await Promise.all([instance(), me(), library()]).catch((cause: unknown) => {
    // Not sent to sign in by itself: if the instance keeps refusing, that would go round for ever.
    if (signedOut(cause)) return null;
    throw cause;
  });
  if (!read) redirect("/signed-out?notice=ended");
  const [about, person, items] = read;
  return (
    <>
      <Header instance={about} person={person.name} />
      <main><Library items={items} instanceName={about.name} studio={`${instanceUrl()}/studio`} /></main>
    </>
  );
}
