"use server";

import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";

import { isDev } from "../env";
import { previewAvailable } from "../preview";
import { PREVIEW_COOKIE, isPreviewCase, type PreviewCase } from "../preview-cases";
import { getSession, writeSession } from "./session";
import type { Role } from "./types";

/** Development only: change the signed-in role. Refused outside development. */
export async function switchRoleAction(role: Role): Promise<void> {
  if (!isDev) throw new Error("The role switcher is only available in development.");
  const session = await getSession();
  if (!session) return;
  await writeSession({ ...session, role });
  revalidatePath("/", "layout");
}

/** Development on sample data only: look at the instance as one of its use cases, or null for its own config. */
export async function switchPreviewAction(preview: PreviewCase | null): Promise<void> {
  if (!previewAvailable()) throw new Error("Use cases can only be previewed in development, on sample data.");
  const jar = await cookies();
  if (isPreviewCase(preview ?? undefined)) jar.set(PREVIEW_COOKIE, preview as PreviewCase, { path: "/", sameSite: "lax", httpOnly: true });
  else jar.delete(PREVIEW_COOKIE);
}
