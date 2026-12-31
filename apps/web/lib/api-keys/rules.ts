import "server-only";

import { NO_KEY_RULES, readKeyRules, type KeyRulesStore } from "@livepeer/api-client";
import { eq, schema, type Database } from "@livepeer/db";

const { instanceSettings } = schema;
const ROW = "key-rules";

/** What everyone's own keys are held to, in a row of `instance_settings`. It is read with every key, so a change holds at once. */
export function postgresKeyRulesStore(db: Database): KeyRulesStore {
  return {
    async read() {
      const [row] = await db.select().from(instanceSettings).where(eq(instanceSettings.id, ROW));
      if (!row) return NO_KEY_RULES;
      const rules = readKeyRules(row.settings);
      // Going on without them would let every key do more than its owners said.
      if (!rules) throw new Error("The rules for API keys can't be read, so no key can be used.");
      return rules;
    },
    async write(rules) {
      const values = { settings: rules, updatedAt: new Date() };
      await db.insert(instanceSettings).values({ id: ROW, ...values }).onConflictDoUpdate({ target: instanceSettings.id, set: values });
    },
  };
}
