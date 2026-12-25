import { headers } from "next/headers";
import { cache } from "react";

import { addressesFrom, type Addresses } from "./env";

/** Where Studio and its instance are, for the request being answered. */
export const addresses = cache(async (): Promise<Addresses> => addressesFrom(await headers()));
