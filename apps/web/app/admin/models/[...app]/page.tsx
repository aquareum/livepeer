import { ConsoleBody } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ApiModel, modelNameFrom } from "@/components/api-view";

type Props = { params: Promise<{ app: string[] }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  return { title: modelNameFrom((await params).app) };
}

export default async function ModelPage({ params }: Props) {
  return <ConsoleBody><ApiModel app={(await params).app} /></ConsoleBody>;
}
