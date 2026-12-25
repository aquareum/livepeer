import "server-only";

import { and, eq, schema, sql, type Database } from "@livepeer/db";

import type { EmailChoiceStore } from "./email";

const { operators } = schema;

/** Each person's email choices, on their row of the team. */
export function postgresEmailChoiceStore(db: Database): EmailChoiceStore {
  return {
    async all() {
      const rows = await db.select({ userId: operators.userId, kinds: operators.emailAlerts, at: operators.emailedAt, problem: operators.emailProblem }).from(operators);
      return new Map(rows.map(({ userId, kinds, at, problem }) => [userId, { kinds, at: at?.toISOString() ?? null, problem }]));
    },
    async choose(userId, kinds) {
      await db.update(operators).set({ emailAlerts: kinds }).where(eq(operators.userId, userId));
    },
    async noted(userId, at, problem) {
      await db.update(operators).set({ emailedAt: new Date(at), emailProblem: problem }).where(eq(operators.userId, userId));
    },
    async claimTest(userId, now, every) {
      const claimed = await db
        .update(operators)
        .set({ emailTestedAt: new Date(now) })
        .where(and(eq(operators.userId, userId), sql`(${operators.emailTestedAt} is null or ${operators.emailTestedAt} <= ${new Date(now - every).toISOString()}::timestamptz)`))
        .returning({ userId: operators.userId });
      return claimed.length > 0;
    },
  };
}
