import { can, operatorCan, type Generation, type OperatorClient } from "@livepeer/api-client";
import { ModelRecordView, networkPrice } from "@livepeer/console";
import { ApiScreen, DataSourceBadge, ModelScreen, ModelsScreen, Playground, exampleCall, keyModels, offeringDescription, offeringLabel, playable, type KeyList, type KeyModel } from "@livepeer/user-app";
import { adminOpenToAll, modeOf } from "@livepeer/config";
import { notFound } from "next/navigation";

import { createApiKeyAction, makeInPlaygroundAction, quoteInPlaygroundAction, changeApiKeyAction, readApiKeyAction, replaceApiKeyAction, revokeApiKeyAction, getRunCostAction, runCapabilityAction } from "@/lib/actions";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { api, currentAccount, personPricing, workspaceOf } from "@/lib/api";
import { getSession } from "@/lib/auth/session";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";
import { appModels } from "@/lib/models";
import { addToSharedApiKeyAction, changeSharedApiKeyAction, createSharedApiKeyAction, readSharedApiKeyAction, replaceSharedApiKeyAction, revokePersonApiKeyAction, revokeSharedApiKeyAction, removeKeyNoticesAction, setKeyNoticesAction, setKeyRulesAction, testKeyNoticesAction } from "@/lib/operator/actions";
import { operatorApi, operatorRoleOf, pricing } from "@/lib/operator/client";
import { sharedKeyRows } from "@/lib/operator/shared-keys";
import { teamKeys } from "@/lib/operator/team-keys";
import { namesOf } from "@/lib/operator/users";
import { operators } from "@/lib/operators";
import { origin } from "@/lib/origin";
import { pricedCatalogue } from "@/lib/playground";
import { runPrice } from "@/lib/playground-models";

/*
 * What is on each page of the API view, which is in the admin for the people who run the instance and in the
 * app for its customers. The frame around it, and where its links go, are the page's.
 */

/** The keys the reader may see: the team's in the admin for those who run the instance, and otherwise their own. */
async function keyList(everyone: boolean, models: KeyModel[]): Promise<{ list: KeyList | null; sources: Parameters<typeof DataSourceBadge>[0]["sources"] }> {
  const session = await getSession();
  if (!session) return { list: null, sources: [] };
  const [using, role, config, rules] = await Promise.all([currentAccount(), everyone ? operatorRoleOf(session) : null, instance(), (await api()).getKeyRules()]);
  // The workspace someone starts in has their own keys: their own, or the company's for whoever runs the instance.
  const starts = using?.id === session.userId || (using?.paid_by === "instance" && using.role === "owner");
  const current = using?.kind === "workspace" && !starts ? using : null;
  const keptBy = current && !can(current.role, "manage_keys") ? current.name : null;
  const account = current && role ? { name: current.name, href: `${ADMIN_PATHS.workspaces}/${encodeURIComponent(current.id)}` } : null;
  const actions = { keptBy, account, create: createApiKeyAction, read: readApiKeyAction, revoke: revokeApiKeyAction, edit: changeApiKeyAction, replace: replaceApiKeyAction, models, rules: rules.data };
  // The keys of the account in use: the reader's own, or a workspace's, which are on no one person's list.
  const own = (!role || current) && keptBy === null ? await (await api()).listApiKeys() : null;
  if (!role) {
    return { list: { ...actions, everyone: false, keys: own?.data.map((key) => ({ ...key, owner: null, own: true })) ?? [], revokeOthers: null, setRules: null, shared: null }, sources: [...(own ? [{ name: "listApiKeys", source: own.source }] : []), { name: "getKeyRules", source: rules.source }] };
  }
  const client = await operatorApi();
  const [all, shared] = await Promise.all([client.listPeopleApiKeys(), client.listSharedApiKeys()]);
  const mayChange = operatorCan(role, "manage_keys");
  const team = adminOpenToAll(config) ? null : [session.userId, ...(await operators().operators()).map((operator) => operator.user_id)];
  const listed = teamKeys(all.data, team);
  const names = await namesOf(client, listed.map((key) => key.user_id));
  return {
    list: {
      ...actions,
      everyone: true,
      keys: [...(own?.data.map((key) => ({ ...key, owner: account, own: true })) ?? []), ...listed.map(({ user_id: id, ...key }) => ({ ...key, own: !current && id === session.userId, owner: id === session.userId ? null : { name: names.get(id) ?? id, href: `${ADMIN_PATHS.team}/${encodeURIComponent(id)}` } }))],
      revokeOthers: mayChange ? revokePersonApiKeyAction : null,
      setRules: mayChange ? setKeyRulesAction : null,
      shared: shared.data && {
        instance: config.name,
        keys: await sharedKeyRows(client, shared.data),
        change: mayChange ? { create: createSharedApiKeyAction, read: readSharedApiKeyAction, edit: changeSharedApiKeyAction, replace: replaceSharedApiKeyAction, revoke: revokeSharedApiKeyAction, addBudget: addToSharedApiKeyAction, setNotices: setKeyNoticesAction, removeNotices: removeKeyNoticesAction, testNotices: testKeyNoticesAction } : null,
      },
    },
    sources: [{ name: "listPeopleApiKeys", source: all.source }, { name: "getKeyRules", source: rules.source }, { name: "listSharedApiKeys", source: shared.source }, { name: "listKeyNotices", source: shared.source }, { name: "budgets.getAllocation", source: shared.source }],
  };
}

/** Keys, and how to use one. */
export async function ApiKeysAndCode({ everyone = false }: { everyone?: boolean }) {
  const { surfaces } = await instance();
  const offerings = await (await api()).listOfferings();
  const [{ list, sources }, [first], from] = await Promise.all([keyList(everyone, keyModels(offerings.data)), pricedCatalogue(offerings.data, await personPricing()).then(playable), origin()]);
  return (
    <>
      <ApiScreen list={list} signInHref="/sign-in?next=%2Fdevelopers" surfaces={surfaces} use={{ origin: from, ...exampleCall(first) }} />
      {isDev ? <DataSourceBadge sources={[...sources, { name: "listOfferings", source: offerings.source }]} /> : null}
    </>
  );
}

/** What can be run, with no controls for anyone. */
export async function Catalogue() {
  const offerings = await (await api()).listOfferings();
  return (
    <>
      <ModelsScreen entries={await pricedCatalogue(offerings.data, await personPricing())} />
      {isDev ? <DataSourceBadge sources={[{ name: "listOfferings", source: offerings.source }]} /> : null}
    </>
  );
}

/** The model an address names, which is written as it is: `blueclaw/chat/qwen3.8-27b`. */
export const modelIn = (segments: ReadonlyArray<string>): string => segments.map(decodeURIComponent).join("/");

/**
 * One model. `operator` is for those who run the instance: they also see how it has done here, what the network
 * asks, and one that isn't on offer. To anyone else, one that isn't on offer doesn't exist.
 */
export async function ModelPage({ app, operator = null }: { app: string; operator?: OperatorClient | null }) {
  const [config, offerings, rule, from] = await Promise.all([instance(), (operator ?? (await api())).listOfferings(), operator ? pricing() : personPricing(), origin()]);
  const offering = offerings.data.find((entry) => entry.app === app);
  if (!offering) notFound();
  const [[entry], models, done] = await Promise.all([pricedCatalogue([offering], rule), appModels([offering]), operator?.getModelRecord(app) ?? null]);
  if (!entry && !operator) notFound();
  const sources = [{ name: "listOfferings", source: offerings.source }, { name: "listRunners", source: models.source }, ...(done ? [{ name: "getModelRecord (from listJobs)", source: done.source }] : [])];
  return (
    <>
      <ModelScreen
        offering={offering}
        name={offeringLabel(app)}
        description={offeringDescription(offering, models.data[0])}
        price={runPrice(offering, rule)}
        placement={entry?.placement ?? null}
        run={(entry && playable([entry])[0]) ?? null}
        origin={from}
        api={config.surfaces.api}
        networkPrice={done && modeOf(config) === "merchant" ? networkPrice(offering) : null}
      >
        {done ? <ModelRecordView record={done.data} /> : null}
      </ModelScreen>
      {isDev ? <DataSourceBadge sources={sources} /> : null}
    </>
  );
}

/** Whether someone has made a picture, and whether a video. */
const madeKinds = (made: Generation[]): Array<"image" | "video"> =>
  (["image", "video"] as const).filter((kind) => made.some(({ state, request }) => state === "succeeded" && request.kind === kind));

/** Run a model and copy the code for it. `jobs` is where the reader's jobs are listed. */
export async function ApiPlayground({ model, jobs }: { model: string | string[] | undefined; jobs: { href: string; label: string } }) {
  const [{ surfaces }, session, client] = await Promise.all([instance(), getSession(), api()]);
  const workspace = session && (await workspaceOf(session));
  const [offerings, made] = await Promise.all([client.listOfferings(), session ? client.listGenerations().catch(() => null) : null]);
  return (
    <>
      <Playground
        models={playable(await pricedCatalogue(offerings.data, await personPricing()))}
        initial={typeof model === "string" ? model : null}
        origin={await origin()}
        api={surfaces.api}
        run={runCapabilityAction.bind(null, workspace)}
        getRunCost={getRunCostAction}
        make={makeInPlaygroundAction.bind(null, workspace)}
        generationsAt="/api/generations"
        // When it can't be read, nothing is called someone's first.
        madeBefore={session && !made ? ["image", "video"] : madeKinds(made?.data ?? [])}
        quote={quoteInPlaygroundAction}
        jobs={jobs}
        signInHref={session ? null : "/sign-in?next=%2Fdevelopers%2Fplayground"}
      />
      {isDev ? <DataSourceBadge sources={[{ name: "listOfferings", source: offerings.source }, { name: "quoteGeneration", source: offerings.source }, { name: "createGeneration", source: offerings.source }, { name: "listGenerations", source: made?.source ?? offerings.source }, { name: "runCapability", source: offerings.source }, { name: "getRunCost", source: offerings.source }]} /> : null}
    </>
  );
}
