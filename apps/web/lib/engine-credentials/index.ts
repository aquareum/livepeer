import "server-only";

import { builderKeyFor, forgetBuilderKey, keptBuilderKey } from "../builder-keys";
import { env } from "../env";
import { pymthouse } from "../payments/pymthouse";

/**
 * What a person sends to the engine: the one place that answers it (docs/pymthouse-payments.md). A credential
 * is looked up by the person's id whenever it is needed, never carried in a cookie or a device session, because
 * a PymtHouse router token lives for minutes.
 */
export interface EngineCredentials {
  /** At sign-in: makes whatever the person's later calls need. Never fails the sign-in; problems are logged. */
  prepare(person: { userId: string }): Promise<void>;
  /** The bearer to send for them now, or null when the instance has none for them. */
  tokenFor(userId: string): Promise<string | null>;
  /** On account deletion: what the instance keeps for them goes. */
  forget(userId: string): Promise<void>;
}

/**
 * A builder key the instance makes for each person and keeps (`payments.provider: "batteries"`). On an instance
 * that can't make one (mock-only, no engine) there is none, except development's `BUILDER_API_KEY`.
 */
const builderKeys: EngineCredentials = {
  async prepare(person) {
    await builderKeyFor(person);
  },
  tokenFor: keptBuilderKey,
  forget: forgetBuilderKey,
};

const reason = (error: unknown) => (error instanceof Error ? error.message : "unknown error");

/** The credentials this instance gives people, by its payment provider. */
export async function engineCredentials(): Promise<EngineCredentials> {
  const sells = await pymthouse();
  if (sells) {
    // A PymtHouse router token, minted for the person by their id at this app (their OIDC subject). The
    // first one also allots them and registers their payment route at PymtHouse.
    return {
      async prepare(person) {
        try {
          await sells.tokens.tokenFor(person.userId);
        } catch (error) {
          console.error(`[auth] no router token for this sign-in yet: ${reason(error)}`);
        }
      },
      async tokenFor(userId) {
        // Scope the direct builder credential to the designated demo subject.
        // Both the allowance read and paid engine requests use this resolver.
        if (userId === env("DEMO_BUILDER_SUBJECT")) {
          if (env("DEMO_BUILDER_USE_OWNER") === "true") {
            return (await sells.client.mintRouterToken(null)).token;
          }
          const key = env("DEMO_BUILDER_API_KEY");
          if (!key) throw new Error("Demo builder credential is missing");
          return (await sells.client.mintRouterToken(userId, key)).token;
        }
        try {
          return await sells.tokens.tokenFor(userId);
        } catch (error) {
          // Without a token nothing paid is sent: the person sees what they can't do rather than a failed page.
          console.error(`[engine] no router token for a request: ${reason(error)}`);
          return null;
        }
      },
      async forget(userId) {
        sells.tokens.forget(userId);
      },
    };
  }
  return builderKeys;
}
