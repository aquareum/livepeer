import "server-only";

import { randomUUID } from "node:crypto";

import { asc, eq, schema, sql, type Database } from "@livepeer/db";

import { seal, unseal } from "../auth/seal";
import { sessionSecret } from "../auth/secret";
import { storeOver } from "../data/database";
import type { WebhookService } from "./settings";

const { alertDestinations, webhookDeliveries } = schema;

/** Who receives the calls, which is sealed whole: an address can be all it takes to post there. */
export interface ConnectedWebhook {
  service: WebhookService;
  url: string;
  /** What each call is signed with. Null for a service whose address is the secret. */
  secret: string | null;
}

/** One destination an owner added in the console. */
export interface AddedDestination {
  id: string;
  name: string;
  /** "unreadable" when the secret it was sealed with has changed since. */
  webhook: ConnectedWebhook | "unreadable";
}

/** The destinations added in the console, sealed with SESSION_SECRET, oldest first. */
function destinationsOver(db: Database, secret: string) {
  const listIn = async (from: Pick<Database, "select">): Promise<AddedDestination[]> => {
    const rows = await from.select().from(alertDestinations).orderBy(asc(alertDestinations.createdAt), asc(alertDestinations.id));
    return rows.map(({ id, name, sealed }) => ({ id, name, webhook: unseal<ConnectedWebhook>(sealed, secret) ?? "unreadable" }));
  };
  return {
    list: () => listIn(db),
    /** Adds one, unless `check` throws at those there are. Nobody else can add one in between. */
    async add(name: string, webhook: ConnectedWebhook, check: (added: AddedDestination[]) => void): Promise<string> {
      return db.transaction(async (tx) => {
        await tx.execute(sql`lock table ${alertDestinations} in share row exclusive mode`);
        check(await listIn(tx));
        const id = `ald_${randomUUID()}`;
        await tx.insert(alertDestinations).values({ id, name, sealed: seal(webhook, secret) });
        return id;
      });
    },
    /** Forgets one, and the calls still waiting for it. */
    async remove(id: string): Promise<string | null> {
      return db.transaction(async (tx) => {
        const [removed] = await tx.delete(alertDestinations).where(eq(alertDestinations.id, id)).returning({ name: alertDestinations.name });
        if (removed) await tx.delete(webhookDeliveries).where(eq(webhookDeliveries.destination, id));
        return removed?.name ?? null;
      });
    },
  };
}

const store = storeOver(destinationsOver);

export const addedDestinations = () => store(sessionSecret());
