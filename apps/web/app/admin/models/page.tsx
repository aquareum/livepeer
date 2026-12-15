import { modeOf } from "@livepeer/config";
import { ConsolePage, ModelsView } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { Catalogue } from "@/components/api-view";
import { ConsoleLink } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { instance } from "@/lib/instance";
import { resetCapabilitiesAction, updateCapabilityAction } from "@/lib/operator/actions";
import { capabilityRows } from "@/lib/operator/capability-rows";
import { operatorApi, pricing } from "@/lib/operator/client";
import { capabilityOverrides } from "@/lib/operator/settings";
import { adminViewer } from "@/lib/operator/standing";
import { playgroundModels } from "@/lib/playground";

export const metadata: Metadata = { title: "Models and services" };

export default async function ModelsPage() {
  // The list is the same for everyone. Those who run the instance also choose what is on it.
  if (!(await adminViewer()).role) return <ConsolePage title="Models and services" description="What you can run here."><Catalogue /></ConsolePage>;
  const client = await operatorApi();
  const config = await instance();
  const { surfaces, mobile } = config;
  const phones = surfaces.mobile === true && Boolean(mobile?.ios?.bundleId || mobile?.android?.applicationId);
  const { rows, source } = await capabilityRows(client);
  const overrides = await capabilityOverrides();
  const playable = new Set((await playgroundModels(rows.map(({ offering }) => offering))).map(({ app }) => app));
  return (
    <ModelsView
      rows={rows}
      defaultMarkup={modeOf(config) === "merchant" ? (await pricing()).default : null}
      playground={ADMIN_PATHS.playground}
      playable={playable}
      Link={ConsoleLink}
      update={updateCapabilityAction}
      placing={surfaces.app || phones}
      overridden={overrides.saved}
      ignored={overrides.ignored}
      reset={resetCapabilitiesAction}
      sources={[{ name: "listOfferings", source }, { name: "updateCapabilitySetting", source: "live" }]}
    />
  );
}
