import { DevelopersLayout, playable } from "@livepeer/user-app";
import { Play } from "lucide-react";
import type { Metadata } from "next";

import { ApiPlayground } from "@/components/api-playground";
import { OlderGateway } from "@/components/older-gateway";
import { addresses } from "@/lib/addresses";
import { catalogue, generations, instance } from "@/lib/api";
import { person, reading } from "@/lib/page";
import { signInOnHomeHref } from "@/lib/paths";

export const metadata: Metadata = { title: "Playground" };

const KINDS = ["image", "video"] as const;

export default async function PlaygroundPage({ searchParams }: { searchParams: Promise<{ model?: string | string[] }> }) {
  const [{ surfaces }, { model }, entries, { instance: origin }, who] = await Promise.all([instance(), searchParams, reading(catalogue()), addresses(), person()]);
  const asked = typeof model === "string" ? model : null;
  // When it can't be read, nothing is called someone's first.
  const made = who ? await generations().catch(() => null) : [];
  return (
    <DevelopersLayout current="/playground" surfaces={surfaces}>
      {entries ? (
        <ApiPlayground
          models={playable(entries)}
          initial={asked}
          origin={origin}
          api={surfaces.api}
          madeBefore={KINDS.filter((kind) => made === null || made.some(({ state, request }) => state === "succeeded" && request.kind === kind))}
          signInHref={who ? null : signInOnHomeHref(`/studio/api/playground${asked ? `?model=${encodeURIComponent(asked)}` : ""}`)}
        />
      ) : (
        <OlderGateway icon={Play} title="The Playground is on the gateway’s own page" href={`${origin}/developers/playground${asked ? `?model=${encodeURIComponent(asked)}` : ""}`} />
      )}
    </DevelopersLayout>
  );
}
