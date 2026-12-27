import type { Metadata } from "next";

import { Library } from "@/components/library";
import { addresses } from "@/lib/addresses";
import { instance, library, offerings } from "@/lib/api";
import { person, reading } from "@/lib/page";

/** Seconds the browser may open this page again from the copy it has (`components/page-copies.ts`). */
export const unstable_dynamicStaleTime = 300;

export const metadata: Metadata = { title: "Library" };

export default async function LibraryPage({ searchParams }: { searchParams: Promise<{ item?: string | string[] }> }) {
  const { item } = await searchParams;
  // A guest sees the library as it starts: empty. Uploading or searching asks them to sign in.
  const signedIn = (await person()) !== null;
  const [items, actions, { name }] = await reading(Promise.all([signedIn ? library() : [], offerings("library"), instance()]));
  return <Library items={items} openOn={typeof item === "string" ? item : null} actions={actions} reportTo={signedIn ? name : null} instanceUrl={(await addresses()).instance} />;
}
