"use client";

import type { OwnApiKeys } from "@livepeer/api-client/types";
import { ApiScreen, type ApiScreenProps, type KeyModel } from "@livepeer/user-app";
import { useEffect } from "react";

import { changeApiKeyAction, createApiKeyAction, readApiKeyAction, replaceApiKeyAction, revokeApiKeyAction } from "@/lib/actions";

/** A card takes a while to fill in, so one is only opened with this much left. */
const SPARE_MS = 2 * 60_000;

export interface ApiPageProps extends Pick<ApiScreenProps, "surfaces" | "use" | "signInHref"> {
  /** Null for a guest. */
  own: OwnApiKeys | null;
  models: KeyModel[];
  /** The workspace in use, or null for the person's own account. */
  workspace: string | null;
  /** In a workspace, its name for a member who may not make its keys. */
  keptBy: string | null;
  /** Back from confirming it is them: "new", or the key they were replacing. */
  resume: string | null;
}

/** The API page's keys, which are the person's own or those of the workspace they work in. */
export function Api({ own, models, workspace, keptBy, resume, ...page }: ApiPageProps) {
  // It opens once. Loading the page again shows the list.
  useEffect(() => {
    if (window.location.search) window.history.replaceState(null, "", window.location.pathname);
  }, []);
  const until = own?.confirmed_until ?? null;
  const confirmed = () => until !== null && Date.parse(until) - SPARE_MS > Date.now();
  return (
    <ApiScreen
      {...page}
      list={
        own && {
          keys: own.keys.map((key) => ({ ...key, owner: null, own: true })),
          everyone: false,
          account: workspace === null ? null : { name: workspace, href: "/studio/settings/workspace" },
          keptBy,
          create: createApiKeyAction,
          read: readApiKeyAction,
          revoke: revokeApiKeyAction,
          edit: changeApiKeyAction,
          replace: replaceApiKeyAction,
          models,
          rules: { maxDays: own.rules.max_days, limitCredits: own.rules.limit_credits, models: own.rules.models },
          setRules: null,
          revokeOthers: null,
          shared: null,
          confirming: { holds: confirmed, start: (errand) => window.location.assign(`/studio/confirm?for=${encodeURIComponent(errand)}`), resume },
        }
      }
    />
  );
}
