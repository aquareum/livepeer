import { Page } from "@livepeer/ui";
import { ConnectScreen } from "@livepeer/user-app";
import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { disconnectAgentAction, setAgentLimitAction } from "@/lib/actions";
import { addresses } from "@/lib/addresses";
import { agents, instance, offerings } from "@/lib/api";
import { person, reading } from "@/lib/page";

export const metadata: Metadata = { title: "Connect" };

/** Something to ask an agent for, by the model it takes. */
const PROMPTS = [
  ["text-to-video", "Make a 5-second clip of a harbour at first light, boats still at anchor."],
  ["text-to-image", "Make three stills of a lighthouse in a storm, then tell me which would work best as an opening shot."],
  ["video-understanding", "Look at the last clip in my library and write a one-line description of it."],
] as const;

export default async function ConnectPage() {
  const { name, surfaces } = await instance();
  if (!surfaces.mcp) notFound();
  const who = await person();
  const [offered, connected] = await reading(Promise.all([offerings(), who ? agents() : []]));
  const apps = new Set(offered.map(({ app }) => app));
  return (
    <Page title="Connect" description="Make and edit video from the agent you already use.">
      <ConnectScreen origin={(await addresses()).instance} instanceName={name} prompts={PROMPTS.filter(([app]) => apps.has(app)).map(([, prompt]) => prompt)} agents={connected} disconnect={disconnectAgentAction} setLimit={setAgentLimitAction} />
    </Page>
  );
}
