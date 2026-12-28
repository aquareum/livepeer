import { modeOf } from "@livepeer/config";
import { ConsolePage, ModelsView } from "@livepeer/console";
import type { Metadata } from "next";

import { Catalogue } from "@/components/api-view";
import { ConsoleLink } from "@/components/console";
import { instance } from "@/lib/instance";
import { resetCapabilitiesAction, updateCapabilityAction } from "@/lib/operator/actions";
import { capabilityRows } from "@/lib/operator/capability-rows";
import { operatorApi, pricing } from "@/lib/operator/client";
import { capabilityOverrides } from "@/lib/operator/settings";
import { adminViewer } from "@/lib/operator/standing";

export const metadata: Metadata = { title: "Models" };

export default async function ModelsPage() {
  // The list is the same for everyone. Those who run the instance also choose what is on it.
  if (!(await adminViewer()).role) return <ConsolePage title="Models" description="What you can run here."><Catalogue /></ConsolePage>;
  const client = await operatorApi();
  const config = await instance();
  const { rows, source } = await capabilityRows(client);
  const [overrides, rule] = await Promise.all([capabilityOverrides(), pricing()]);
  const sells = modeOf(config) === "merchant";
  return (
    <ModelsView
      rows={rows}
      defaultMarkup={sells && !rule.keptBack ? rule.default : null}
      oneMarkup={sells && rule.keptBack ? rule.default : null}
      Link={ConsoleLink}
      update={updateCapabilityAction}
      overridden={overrides.saved}
      ignored={overrides.ignored}
      reset={resetCapabilitiesAction}
      sources={[{ name: "listOfferings", source }, { name: "updateCapabilitySetting", source: "live" }]}
    />
  );
}
