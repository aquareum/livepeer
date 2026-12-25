import { DevelopersLayout, offeringLabel } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ModelPage, modelIn } from "@/components/api-view";
import { instance } from "@/lib/instance";

interface Props {
  params: Promise<{ app: string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: offeringLabel(modelIn((await params).app)) };
}

export default async function Page({ params }: Props) {
  const { surfaces } = await instance();
  return (
    <DevelopersLayout current="/models" surfaces={surfaces}>
      <ModelPage app={modelIn((await params).app)} />
    </DevelopersLayout>
  );
}
