import "server-only";

import { isTimeZone } from "@livepeer/api-client";
import { cookies } from "next/headers";

import { ZONE_COOKIE } from "./zone-cookie";

/** Where the person reading is, as their browser last said, so that today is their today. Undefined until it has. */
export async function readerZone(): Promise<string | undefined> {
  const zone = (await cookies()).get(ZONE_COOKIE)?.value;
  return zone && isTimeZone(zone) ? zone : undefined;
}
