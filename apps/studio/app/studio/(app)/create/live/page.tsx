import type { Metadata } from "next";

import { Live } from "@/components/live";
import { destinations, instance, looks, offerings } from "@/lib/api";
import { person, reading } from "@/lib/page";

export const metadata: Metadata = { title: "Live" };

export default async function LivePage() {
  // Saved looks and destinations belong to an account; a guest starts with none.
  const who = await person();
  const [offered, saved, places, { content }] = await reading(Promise.all([offerings("live"), who ? looks() : [], who ? destinations() : [], instance()]));
  return <Live offerings={offered} looks={saved} destinations={places} characters={content.characters} />;
}
