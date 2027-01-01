import { DevelopersLayout, ModelsScreen } from "@livepeer/user-app";
import { Blocks } from "lucide-react";
import type { Metadata } from "next";

import { OlderGateway } from "@/components/older-gateway";
import { addresses } from "@/lib/addresses";
import { catalogue, instance } from "@/lib/api";
import { reading } from "@/lib/page";

export const metadata: Metadata = { title: "Models" };

export default async function ModelsPage() {
  const [{ surfaces }, entries, { instance: origin }] = await Promise.all([instance(), reading(catalogue()), addresses()]);
  return (
    <DevelopersLayout current="/models" surfaces={surfaces}>
      {entries ? <ModelsScreen entries={entries} /> : <OlderGateway icon={Blocks} title="Models are on the gateway’s own page" href={`${origin}/developers/models`} />}
    </DevelopersLayout>
  );
}
