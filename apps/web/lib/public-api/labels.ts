import "server-only";

import type { AgentModelEntry, ApiClient, AppModel, CapabilityLabel, CatalogueModel, ChatAvailability, Offering, PrivacyDescription, StudioMedium } from "@livepeer/api-client";
import { agentModelEntries, appName, modelLabel, workLabel } from "@livepeer/user-app/capability-menu";
import { describePrivacy } from "@livepeer/user-app/privacy";
import { describeStudio } from "@livepeer/user-app/studio-mediums";

import { apiFor, pricingIn } from "../api";
import { chatUnavailable, composerOfferings, liveOfferings, mediaActions, studioOfferings } from "../catalogue";
import { adultContentShown } from "../content";
import { developerTabs } from "../developers";
import release from "../../../../release.config.json";
import { instance } from "../instance";
import { appModels } from "../models";
import { pricedCatalogue } from "../playground";
import type { Account, CapabilityPlace } from "./operations";

/**
 * The readable name of each capability on offer, and of each model the agent can run on. The naming rules live in one place
 * (`capability-menu.ts`), so clients that can't run them, such as the native apps, ask for the result.
 */
export async function capabilityLabels(): Promise<CapabilityLabel[]> {
  // Everything on the network is named, offered or not: a job in someone's history may have run one since switched off.
  const offerings = (await (await apiFor(null, "network")).listOfferings()).data;
  const models = new Map((await appModels(offerings)).data.map((model) => [model.app, model]));
  const labels = [...new Set(offerings.map((offering) => offering.app))].map((app) => ({ app, name: appName(app, models.get(app)), work: workLabel(app, models.get(app)) }));
  // The language models the agent runs on are named too, as its model menu names them: a step the agent
  // planned names the model it used.
  const known = new Set(labels.map((label) => label.app));
  const agent = (await (await apiFor(null, "network")).listAgentModels()).data.filter((model) => !known.has(model.app));
  return [...labels, ...agent.map((model) => ({ app: model.app, name: modelLabel(model.model), work: modelLabel(model.model) }))];
}

/**
 * The agent's model menu, one row per model, by the same rules as the web's (`agentModelEntries`). Read with the
 * caller's own client: the menu lists the models their agent will really run on.
 */
export async function agentModelMenu(client: ApiClient): Promise<AgentModelEntry[]> {
  const models = (await client.listAgentModels()).data;
  return agentModelEntries(models).map((entry) => ({ ...entry, also: entry.also ?? [] }));
}

/**
 * Whether the caller's agent has a language model to answer with, by the rule the web's composer uses
 * (`chatUnavailable`), so a client that can't run it knows before anything is sent.
 */
export async function chatAvailability(client: ApiClient): Promise<ChatAvailability> {
  // Asked for no texts, the client says which model would make vectors, and spends nothing.
  const [agentModels, offerings, vectors] = await Promise.all([client.listAgentModels(), client.listOfferings(), client.embedTexts([])]);
  const available = !chatUnavailable(agentModels, offerings.data);
  return { available, memory: { extract: available, embeddings: vectors.data.model !== null } };
}

/** The studio's mediums and modes, as the web's studio has them: what the caller may use there, against what the network offers now. */
export async function studioMediums(client: ApiClient): Promise<StudioMedium[]> {
  const network = (await (await apiFor(null, "network")).listOfferings()).data;
  return describeStudio(network, await studioOfferings((await client.listOfferings()).data));
}

/** Who can see a job on this instance, as Settings ▸ Privacy says it. */
export async function privacyDescription(): Promise<PrivacyDescription> {
  const { surfaces } = await instance();
  return { ...describePrivacy(surfaces.app), source: `https://github.com/${release.org}/${release.repo}#readme` };
}

/** What the instance offers in one part of its interface, by the rules its own pages use. */
export async function offeredIn(client: ApiClient, place: CapabilityPlace): Promise<Offering[]> {
  switch (place) {
    case "chat":
      return composerOfferings((await client.listOfferings()).data);
    case "live":
      return liveOfferings((await client.listOfferings()).data);
    case "library":
      // Each runs from its model's page, which is there only with the developer pages.
      return developerTabs((await instance()).surfaces).includes("/developers/models") ? mediaActions((await client.listOfferings()).data) : [];
    case "create":
      return studioOfferings((await client.listOfferings()).data);
  }
}

/** Everything on offer, with its price and how it is run, as the web's own pages have it. */
export const offeredCatalogue = async (client: ApiClient, workspaceId: string | null): Promise<CatalogueModel[]> => pricedCatalogue((await client.listOfferings()).data, await pricingIn(workspaceId, await instance()));

/** The model behind each capability on offer, for the pickers and the agent's steps. */
export async function offeredModels(client: ApiClient): Promise<AppModel[]> {
  return (await appModels((await client.listOfferings()).data)).data;
}

/** Whether a caller is shown what is for adults only. Never on a phone: app stores leave that to the web. */
export async function adultShown(client: ApiClient, account: Account | null): Promise<boolean> {
  return account !== null && account.deviceId === null && adultContentShown(client);
}
