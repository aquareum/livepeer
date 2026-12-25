import { ConsolePage } from "@livepeer/console";
import { offeringLabel } from "@livepeer/user-app";
import type { Metadata } from "next";

import { ModelPage, modelIn } from "@/components/api-view";
import { operatorApi } from "@/lib/operator/client";
import { adminViewer } from "@/lib/operator/standing";

interface Props {
  params: Promise<{ app: string[] }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: offeringLabel(modelIn((await params).app)) };
}

export default async function Page({ params }: Props) {
  const app = modelIn((await params).app);
  // How it has done on the instance is for those who run it.
  const { role } = await adminViewer();
  return (
    <ConsolePage title={offeringLabel(app)}>
      <ModelPage app={app} operator={role ? await operatorApi() : null} />
    </ConsolePage>
  );
}
