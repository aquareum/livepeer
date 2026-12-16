import { modeOf } from "@livepeer/config";
import { SettingsView } from "@livepeer/operator-console";
import type { Metadata } from "next";

import { ConsoleLink } from "@/components/console";
import { ADMIN_PATHS } from "@/lib/admin-paths";
import { resetInstanceSettingsAction, saveInstanceSettingsAction } from "@/lib/operator/actions";
import { operatorApi } from "@/lib/operator/client";
import { instance } from "@/lib/instance";
import { settingsOf } from "@/lib/instance-overrides";
import { currentSettings } from "@/lib/operator/settings";
import { previewCase } from "@/lib/preview";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const { features } = (await operatorApi()).provider;
  const { settings, source, saved, ignored } = await currentSettings();
  const config = await instance();
  const apps = config.mobile;
  return (
    <SettingsView
      // Locally, the use case being previewed is shown as if it were how the instance is set up.
      initial={(await previewCase()) ? settingsOf(config) : settings}
      payer={modeOf(config)}
      canCharge={features.plans || features.credit_packs}
      pricingHref={ADMIN_PATHS.pricing}
      Link={ConsoleLink}
      phoneAppsNamed={Boolean(apps?.ios?.bundleId || apps?.android?.applicationId)}
      source={source}
      overridden={saved}
      ignored={ignored}
      save={saveInstanceSettingsAction}
      reset={resetInstanceSettingsAction}
    />
  );
}
