import type { Metadata } from "next";

import { WorkspacePage } from "@/components/workspace-page";
import { workspaceTitle } from "@/lib/operator/page-titles";

type Props = { params: Promise<{ id: string }> };

export const generateMetadata = async ({ params }: Props): Promise<Metadata> => ({ title: await workspaceTitle(decodeURIComponent((await params).id)) });

/** One workspace, whoever it belongs to. */
export default async function Page({ params }: Props) {
  return <WorkspacePage id={decodeURIComponent((await params).id)} />;
}
