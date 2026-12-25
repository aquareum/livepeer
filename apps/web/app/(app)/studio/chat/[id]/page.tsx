import { DataSourceBadge } from "@livepeer/user-app";
import type { Metadata } from "next";

import { Chat } from "@/components/chat";
import { api } from "@/lib/api";
import { getSession } from "@/lib/auth/session";
import { chatUnavailable, composerOfferings } from "@/lib/catalogue";
import { personalComposerDefaults, personalMemory } from "@/lib/composer-defaults";
import { charactersEnabled } from "@/lib/content";
import { deviceAccount } from "@/lib/device-account";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";
import { appModels } from "@/lib/models";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const conversation = await (await api()).getConversation((await params).id);
  return { title: conversation.data?.title ?? "Chat" };
}

export default async function ChatPage({ params }: Props) {
  const { id } = await params;
  const client = await api();
  const [conversation, offerings, agentModels] = await Promise.all([client.getConversation(id), client.listOfferings(), client.listAgentModels()]);
  const offered = await composerOfferings(offerings.data);
  const models = await appModels(offered);
  const props = { offerings: offered, agentModels: agentModels.data, chatUnavailable: chatUnavailable(agentModels, offerings.data), models: models.data, characters: await charactersEnabled(), reportTo: (await getSession()) ? (await instance()).name : null, deviceAccount: await deviceAccount(), defaults: await personalComposerDefaults(), memory: await personalMemory() };
  return (
    <>
      <Chat id={id} conversation={conversation.data} {...props} />
      {isDev ? (
        <DataSourceBadge
          sources={[
            { name: "listOfferings", source: offerings.source },
            { name: "listAgentModels", source: agentModels.source },
            { name: "listRunners (models)", source: models.source },
            { name: "getConversation", source: conversation.source },
            { name: "sendMessage", source: "mock" },
          ]}
        />
      ) : null}
    </>
  );
}
