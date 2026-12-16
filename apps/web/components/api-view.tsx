import { can, operatorCan } from "@livepeer/api-client";
import { ApiScreen, DataSourceBadge, ModelsScreen, Playground, callFor, type KeyList } from "@livepeer/user-app";
import { adminOpenToAll } from "@livepeer/config";

import { createApiKeyAction, getGenerationAction, makeInPlaygroundAction, quoteInPlaygroundAction, revokeApiKeyAction, runCapabilityAction } from "@/lib/actions";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { api, currentAccount } from "@/lib/api";
import { getSession } from "@/lib/auth/session";
import { catalogue } from "@/lib/catalogue";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";
import { addToSharedApiKeyAction, createSharedApiKeyAction, revokePersonApiKeyAction, revokeSharedApiKeyAction } from "@/lib/operator/actions";
import { operatorApi, operatorRoleOf, pricing } from "@/lib/operator/client";
import { sharedKeyRows } from "@/lib/operator/shared-keys";
import { teamKeys } from "@/lib/operator/team-keys";
import { namesOf } from "@/lib/operator/users";
import { operators } from "@/lib/operators";
import { origin } from "@/lib/origin";
import { playgroundModels } from "@/lib/playground";
import { runPrice } from "@/lib/playground-models";

/*
 * What is on each page of the API view, which is in the admin for the people who run the instance and in the
 * app for its customers. The frame around it, and where its links go, are the page's.
 */

/** The keys the reader may see: the team's in the admin for those who run the instance, and otherwise their own. */
async function keyList(everyone: boolean): Promise<{ list: KeyList | null; sources: Parameters<typeof DataSourceBadge>[0]["sources"] }> {
  const session = await getSession();
  if (!session) return { list: null, sources: [] };
  const [using, role, config] = await Promise.all([currentAccount(), everyone ? operatorRoleOf(session) : null, instance()]);
  const current = using?.kind === "workspace" ? using : null;
  const keptBy = current && !can(current.role, "manage_keys") ? current.name : null;
  const account = current && role ? { name: current.name, href: `${ADMIN_PATHS.workspaces}/${encodeURIComponent(current.id)}` } : null;
  const actions = { keptBy, account, create: createApiKeyAction, revoke: revokeApiKeyAction };
  // The keys of the account in use: the reader's own, or a workspace's, which are on no one person's list.
  const own = (!role || current) && keptBy === null ? await (await api()).listApiKeys() : null;
  if (!role) {
    return { list: { ...actions, everyone: false, customersOwn: false, keys: own?.data.map((key) => ({ ...key, owner: null, own: true })) ?? [], revokeOthers: null, shared: null }, sources: own ? [{ name: "listApiKeys", source: own.source }] : [] };
  }
  const client = await operatorApi();
  const [all, shared] = await Promise.all([client.listPeopleApiKeys(), client.listSharedApiKeys()]);
  const mayChange = operatorCan(role, "manage_keys");
  const team = adminOpenToAll(config) ? null : [session.userId, ...(await operators().operators()).map((operator) => operator.user_id)];
  const people = team === null ? ADMIN_PATHS.team : ADMIN_PATHS.customers;
  const listed = teamKeys(all.data, team);
  const names = await namesOf(client, listed.map((key) => key.user_id));
  return {
    list: {
      ...actions,
      everyone: true,
      customersOwn: team !== null,
      keys: [...(own?.data.map((key) => ({ ...key, owner: account, own: true })) ?? []), ...listed.map(({ user_id: id, ...key }) => ({ ...key, own: !current && id === session.userId, owner: id === session.userId ? null : { name: names.get(id) ?? id, href: `${people}/${encodeURIComponent(id)}` } }))],
      revokeOthers: mayChange ? revokePersonApiKeyAction : null,
      shared: shared.data && {
        instance: config.name,
        keys: await sharedKeyRows(client, shared.data),
        change: mayChange ? { create: createSharedApiKeyAction, revoke: revokeSharedApiKeyAction, addBudget: addToSharedApiKeyAction } : null,
      },
    },
    sources: [{ name: "listPeopleApiKeys", source: all.source }, { name: "listSharedApiKeys", source: shared.source }, { name: "budgets.getAllocation", source: shared.source }],
  };
}

/** Keys, and how to use one. */
export async function ApiKeysAndCode({ everyone = false }: { everyone?: boolean }) {
  const { name, surfaces } = await instance();
  const offerings = await (await api()).listOfferings();
  const [{ list, sources }, [first], from] = await Promise.all([keyList(everyone), playgroundModels(offerings.data), origin()]);
  return (
    <>
      <ApiScreen list={list} signInHref="/sign-in?next=%2Fdevelopers" use={{ origin: from, instanceName: name, surfaces, call: first ? callFor(first, first.request) : null }} />
      {isDev ? <DataSourceBadge sources={[...sources, { name: "listOfferings", source: offerings.source }]} /> : null}
    </>
  );
}

/** What can be run, with no controls for anyone. */
export async function Catalogue() {
  const offerings = await (await api()).listOfferings();
  const [entries, models, rule] = await Promise.all([catalogue(offerings.data), playgroundModels(offerings.data), pricing()]);
  const playable = new Set(models.map(({ app }) => app));
  return (
    <>
      <ModelsScreen entries={entries.map(({ offering, kind, placement }) => ({ offering, kind, placement, price: runPrice(offering, rule), playable: playable.has(offering.app) }))} />
      {isDev ? <DataSourceBadge sources={[{ name: "listOfferings", source: offerings.source }]} /> : null}
    </>
  );
}

/** Run a model or service and copy the code for it. `jobs` is where the reader's jobs are listed. */
export async function ApiPlayground({ model, jobs }: { model: string | string[] | undefined; jobs: { href: string; label: string } }) {
  const [{ surfaces }, session, client] = await Promise.all([instance(), getSession(), api()]);
  const offerings = await client.listOfferings();
  return (
    <>
      <Playground
        models={await playgroundModels(offerings.data)}
        initial={typeof model === "string" ? model : null}
        origin={await origin()}
        api={surfaces.api}
        run={runCapabilityAction}
        make={makeInPlaygroundAction}
        quote={quoteInPlaygroundAction}
        getGeneration={getGenerationAction}
        jobs={jobs}
        signInHref={session ? null : "/sign-in?next=%2Fdevelopers%2Fplayground"}
      />
      {isDev ? <DataSourceBadge sources={[{ name: "listOfferings", source: offerings.source }, { name: "quoteGeneration", source: offerings.source }, { name: "createGeneration", source: offerings.source }, { name: "runCapability", source: offerings.source }]} /> : null}
    </>
  );
}
