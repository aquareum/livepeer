import { DevelopersLayout } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ApiModel, modelNameFrom } from "@/components/api-view";
import { instance } from "@/lib/instance";

type Props = { params: Promise<{ app: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: modelNameFrom((await params).app) };
}

export default async function ModelPage({ params }: Props) {
  const { surfaces } = await instance();
  return (
    <DevelopersLayout current="/models" surfaces={surfaces}>
      <ApiModel app={(await params).app} />
    </DevelopersLayout>
  );
}
