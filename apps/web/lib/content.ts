import "server-only";

import type { ApiClient } from "@livepeer/api-client";

import { getSession } from "./auth/session";
import { instance } from "./instance";

/** Adult content is shown only when the operator offers it and a signed-in user has switched it on. */
export async function adultContent(client: ApiClient): Promise<{ offered: boolean; shown: boolean }> {
  const offered = (await instance()).content?.adultContent ?? false;
  return { offered, shown: offered && (await getSession()) !== null && (await adultContentShown(client)) };
}

/** The same for a client whose person is known to be signed in. */
export async function adultContentShown(client: ApiClient): Promise<boolean> {
  if (!((await instance()).content?.adultContent ?? false)) return false;
  try {
    const { data } = await client.getPreferences();
    return data.ageConfirmed && data.adultContent;
  } catch {
    // What the person chose can't be read right now, so nothing for adults is shown.
    return false;
  }
}

export async function charactersEnabled(): Promise<boolean> {
  return (await instance()).content?.characters ?? true;
}
