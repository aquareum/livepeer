import { ConnectScreen, DataSourceBadge } from "@livepeer/user-app";

import { disconnectAgentAction, setAgentLimitAction } from "@/lib/actions";
import { agentConnections } from "@/lib/agents";
import { api } from "@/lib/api";
import { getSession } from "@/lib/auth/session";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";
import { origin } from "@/lib/origin";

/** Something to ask an agent for, by the model it takes. */
const PROMPTS = [
  ["text-to-video", "Make a 5-second clip of a harbour at first light, boats still at anchor."],
  ["text-to-image", "Make three stills of a lighthouse in a storm, then tell me which would work best as an opening shot."],
  ["video-understanding", "Look at the last clip in my library and write a one-line description of it."],
] as const;

export const CONNECT_LINE = "Make and edit video from the agent you already use.";

/** Connecting an agent, the same in the app and in the admin. */
export async function ConnectView() {
  const [{ name }, session, client, from] = await Promise.all([instance(), getSession(), api(), origin()]);
  const offerings = await client.listOfferings();
  const offered = new Set(offerings.data.map(({ app }) => app));
  return (
    <>
      <ConnectScreen origin={from} instanceName={name} prompts={PROMPTS.filter(([app]) => offered.has(app)).map(([, prompt]) => prompt)} agents={session ? await agentConnections().list(session.userId) : []} disconnect={disconnectAgentAction} setLimit={setAgentLimitAction} />
      {isDev ? <DataSourceBadge sources={[{ name: "listOfferings", source: offerings.source }, { name: "list_agents", source: "live" }]} /> : null}
    </>
  );
}
