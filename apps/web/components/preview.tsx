import { adminOpenToAll, modeOf } from "@livepeer/config";

import { getSession } from "@/lib/auth/session";
import { isDev } from "@/lib/env";
import { instance } from "@/lib/instance";
import { previewAvailable, previewCase } from "@/lib/preview";

import { PreviewSwitch } from "./preview-switch";

/** The development switcher, for every page and for nobody outside development. */
export async function Preview() {
  if (!isDev) return null;
  const config = await instance();
  return <PreviewSwitch preview={await previewCase()} cases={previewAvailable()} role={(await getSession())?.role ?? null} customers={modeOf(config) === "merchant" && !adminOpenToAll(config)} />;
}
