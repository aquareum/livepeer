import { modeOf, pricingOf } from "@livepeer/config";
import { SettingsView } from "@livepeer/console";
import type { Metadata } from "next";

import { resetInstanceSettingsAction, saveInstanceSettingsAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { instance } from "@/lib/instance";
import { settingsOf } from "@/lib/instance-overrides";
import { currentSettings } from "@/lib/operator/settings";
import { previewCase } from "@/lib/preview";
import { takesCustomersCards } from "@/lib/sales";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { features } = (await operatorApi()).provider;
  const { settings, source, saved, ignored, deployedSelling } = await currentSettings();
  const config = await instance();
  const apps = config.mobile;
  return (
    <SettingsView
      // Locally, the use case being previewed is shown as if it were how the instance is set up.
      initial={(await previewCase()) ? settingsOf(config) : settings}
      payer={modeOf(config)}
      // One deployed to sell can go back to it after stopping, even where the provider can't charge.
      canStartSelling={features.plans || features.credit_packs || takesCustomersCards() || deployedSelling}
      creditsPerUsd={pricingOf(config).creditsPerUsd}
      phoneAppsNamed={Boolean(apps?.ios?.bundleId || apps?.android?.applicationId)}
      source={source}
      overridden={saved}
      ignored={ignored}
      save={saveInstanceSettingsAction}
      reset={resetInstanceSettingsAction}
    />
  );
}
