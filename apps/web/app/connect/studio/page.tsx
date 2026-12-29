import { AllowStudio } from "@livepeer/console";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";

import { signInAgainPath } from "@/lib/auth/fresh";
import { getSession } from "@/lib/auth/session";
import { ALLOW_STUDIO_PATH, hostedStudio, mayAllowStudio, studioAllowed } from "@/lib/hosted-studio";
import { brandOf, instance } from "@/lib/instance";
import { allowStudioAction } from "@/lib/operators/allow-studio";
import { origin } from "@/lib/origin";

export const metadata: Metadata = { title: "Allow Livepeer Studio", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Where whoever runs the instance lets in the Studio anyone can use, once (`docs/any-gateway.md`). Studio gives its people this link to send them. */
export default async function AllowStudioPage() {
  const studio = hostedStudio();
  if (!studio) notFound();
  const session = await getSession();
  if (!session) redirect(`/sign-in?next=${encodeURIComponent(ALLOW_STUDIO_PATH)}`);
  const may = await mayAllowStudio(session);
  const allowed = (await studioAllowed(studio)) !== null;
  if (may === "sign-in-again" && !allowed) redirect(signInAgainPath(ALLOW_STUDIO_PATH));
  const config = await instance();
  return (
    <AllowStudio
      brand={brandOf(config)}
      studio={{ name: studio.name, host: new URL(studio.origin).host, href: `${studio.origin}/studio/gateway?to=${encodeURIComponent(await origin())}` }}
      allowed={allowed}
      mayAllow={may !== "no"}
      home={config.surfaces.console ? "/console" : "/"}
      allow={allowStudioAction}
    />
  );
}
