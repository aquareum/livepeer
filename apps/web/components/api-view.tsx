import { can } from "@livepeer/api-client";
import { DataSourceBadge, DevelopersOverview, ExamplesScreen, KeysScreen, KeysUnavailable, ModelScreen, ModelsScreen, Playground } from "@livepeer/user-app";
import { notFound } from "next/navigation";

import { analyseVideoAction, createApiKeyAction, revokeApiKeyAction, runCapabilityAction, startPlaygroundSessionAction, stopLiveSessionAction } from "@/lib/actions";
import { api, currentAccount } from "@/lib/api";
import { getSession } from "@/lib/auth/session";
import { catalogue } from "@/lib/catalogue";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";
import { origin } from "@/lib/origin";

/*
 * What is on each tab of the API view, which is in the admin for the people who run the instance and in the
 * app for its customers. The frame around it, and where its links go, are the page's.
 */

export async function ApiOverview() {
  const { name, surfaces } = await instance();
  return <DevelopersOverview origin={await origin()} instanceName={name} surfaces={surfaces} signedIn={(await getSession()) !== null} />;
}

/** The person's own keys. */
export async function OwnKeys() {
  const current = await currentAccount();
  if (current && !can(current.role, "manage_keys")) return <KeysUnavailable workspace={current.name} />;
  const keys = await (await api()).listApiKeys();
  return (
    <>
      <KeysScreen initialKeys={keys.data} create={createApiKeyAction} revoke={revokeApiKeyAction} />
      {isDev ? <DataSourceBadge sources={[{ name: "listApiKeys", source: keys.source }]} /> : null}
    </>
  );
}

/** What can be run, with no controls for anyone. */
export async function Catalogue() {
  const offerings = await (await api()).listOfferings();
  return (
    <>
      <ModelsScreen entries={await catalogue(offerings.data)} />
      {isDev ? <DataSourceBadge sources={[{ name: "listOfferings", source: offerings.source }]} /> : null}
    </>
  );
}

export const modelNameFrom = (app: string[]): string => app.map(decodeURIComponent).join("/");

/** One model or service: its price, its parameters and a way to try it. */
export async function ApiModel({ app }: { app: string[] }) {
  const { surfaces } = await instance();
  const offerings = await (await api()).listOfferings();
  const entry = (await catalogue(offerings.data)).find((candidate) => candidate.offering.app === modelNameFrom(app));
  if (!entry) notFound();
  return (
    <>
      <ModelScreen entry={entry} origin={await origin()} run={runCapabilityAction} api={surfaces.api} />
      {isDev ? <DataSourceBadge sources={[{ name: "listOfferings", source: offerings.source }, { name: "runCapability", source: "mock" }]} /> : null}
    </>
  );
}

/** API code: served only with the API on. The proxy checks this too. */
export async function ApiPlayground() {
  if (!(await instance()).surfaces.api) notFound();
  return (
    <>
      <Playground origin={await origin()} analyse={analyseVideoAction} startSession={startPlaygroundSessionAction} stopSession={stopLiveSessionAction} />
      {isDev ? <DataSourceBadge sources={[{ name: "analyseVideo", source: "mock" }, { name: "startLiveSession", source: "mock" }]} /> : null}
    </>
  );
}

export async function ApiExamples() {
  if (!(await instance()).surfaces.api) notFound();
  const examples = await (await api()).listExampleApps();
  return (
    <>
      <ExamplesScreen examples={examples.data} />
      {isDev ? <DataSourceBadge sources={[{ name: "listExampleApps", source: examples.source }]} /> : null}
    </>
  );
}
