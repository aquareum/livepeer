import { DevelopersLayout, ModelScreen, offeringDescription, offeringLabel, playable } from "@livepeer/user-app";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { addresses } from "@/lib/addresses";
import { catalogue, instance, models } from "@/lib/api";
import { reading } from "@/lib/page";

interface Props {
  params: Promise<{ app: string[] }>;
}

/** The model an address names, which is written as it is: `blueclaw/chat/qwen3.8-27b`. */
const named = async (params: Props["params"]): Promise<string> => (await params).app.map(decodeURIComponent).join("/");

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: offeringLabel(await named(params)) };
}

export default async function ModelPage({ params }: Props) {
  const [app, { surfaces }, entries, known, { instance: origin }] = await Promise.all([named(params), instance(), reading(catalogue()), reading(models()), addresses()]);
  // The list says where an older gateway has them.
  if (!entries) redirect("/studio/api/models");
  const entry = entries.find(({ offering }) => offering.app === app);
  if (!entry) notFound();
  const { offering, placement, price } = entry;
  return (
    <DevelopersLayout current="/models" surfaces={surfaces}>
      <ModelScreen
        offering={offering}
        name={offeringLabel(app)}
        description={offeringDescription(offering, known.find((model) => model.app === app))}
        price={price}
        placement={placement}
        run={playable([entry])[0] ?? null}
        origin={origin}
        api={surfaces.api}
        networkPrice={null}
      />
    </DevelopersLayout>
  );
}
