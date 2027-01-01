import { DevelopersLayout, offeringLabel } from "@livepeer/user-app";
import type { Metadata } from "next";
import { redirect } from "next/navigation";

import { ModelPage, modelIn } from "@/components/api-view";
import { instance } from "@/lib/instance";

interface Props {
  params: Promise<{ app: string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: offeringLabel(modelIn((await params).app)) };
}

export default async function Page({ params }: Props) {
  const [{ surfaces }, { app }] = await Promise.all([instance(), params]);
  if (surfaces.app) redirect(`/studio/api/models/${app.join("/")}`);
  return (
    <DevelopersLayout current="/models" surfaces={surfaces}>
      <ModelPage app={modelIn(app)} />
    </DevelopersLayout>
  );
}
