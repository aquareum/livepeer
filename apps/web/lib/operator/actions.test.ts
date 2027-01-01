import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

/**
 * Every server action in the console says what it needs of the caller's role, where a reader can see it: a
 * call to `operatorApi("…")` or `requireOperator("…")` naming the change. The few that act only on the
 * caller's own place are listed here, so a new action can't be added without someone deciding.
 */
const OWN = ["revokeOperatorPhoneAction", "seeNewPhonesAction", "dismissNewPhonesAction", "removeOperatorAction", "finishPausedChangeAction", "askToConfirmAction", "confirmChangeAction", "askToSetUpPasskeyAction", "setUpPasskeyAction", "askToTryPasskeyAction", "tryPasskeyAction", "removePasskeyAction", "dropPausedChangeAction", "chooseEmailAlertsAction", "testEmailAlertAction"];

/** Reads a page asks for after it has loaded. Every operator may read, so they name no change, and make none. */
const READS = { readJobDetailAction: "getJobDetail", countUpdateStopsAction: "countUpdateStops", readSharedApiKeyAction: "listSharedApiKeys" } as const;

/** Prices, the same for anyone who asks. Every operator may read, and no operator client is taken. */
const PRICES = ["quoteEthAction"];

/** Codes the seller of ETH sends whoever is buying, and checks. They change nothing here, and each names who may ask. */
const BUYER_CODES = ["sendBuyerCodeAction", "checkBuyerCodeAction"];

/** Reads that take no operator client: public figures on Arbitrum One, and a card payment, asked of the clearinghouse with the reader token. Each names who may ask. */
const PUBLIC_READS = ["readClearinghouseFundsAction", "readTopUpAction", "readTakingBackAction", "readCardPaymentAction", ...BUYER_CODES];

const source = readFileSync(path.join(import.meta.dirname, "actions.ts"), "utf8");
const actions = source.split(/\n(?=export async function |export const \w+ = change\()/).slice(1).map((body) => ({ name: /^export (?:async function|const) (\w+)/.exec(body)![1]!, body }));

describe("the console's server actions", () => {
  it("each name the change they make, so the caller's role is checked", () => {
    expect(actions.length).toBeGreaterThan(20);
    for (const { name, body } of actions) {
      if (OWN.includes(name) || name in READS) continue;
      if (PRICES.includes(name)) {
        expect(body, name).toMatch(/await requireOperator\(\)/);
        expect(body, name).not.toMatch(/operatorApi\(/);
        continue;
      }
      if (PUBLIC_READS.includes(name)) {
        expect(body, name).toMatch(/await requireOperator\("manage_grants"\)/);
        expect(body, name).not.toMatch(/operatorApi\(/);
        continue;
      }
      expect(body, name).toMatch(/(operatorApi|requireOperator)\((?!\))/);
      // No bare guard beside it that would hand back a client without the check.
      expect(body, name).not.toMatch(/operatorApi\(\)/);
    }
  });

  it("let a read through for every operator, and only as that one read", () => {
    for (const [name, call] of Object.entries(READS)) {
      const { body } = actions.find((action) => action.name === name)!;
      expect(body.match(/operatorApi\(/g), name).toHaveLength(1);
      expect(body, name).toMatch(new RegExp(`(\\(await operatorApi\\(\\)\\)|const client = await operatorApi\\(\\);\\n.*\\(await client)\\.${call}\\(`));
    }
  });

  it("are each made with change() when they name a change, so an old sign-in pauses them instead of losing them", () => {
    const names = new Set<string>();
    for (const { name, body } of actions) {
      const made = /^export const \w+ = change\("(\w+)"/.exec(body)?.[1];
      // Naming a change, or guarding one on the way, is what can be refused for an old sign-in.
      if (/(operatorApi|requireOperator)\("/.test(body)) expect(made !== undefined || PUBLIC_READS.includes(name), name).toBe(true);
      if (!made) continue;
      expect(names.has(made), made).toBe(false);
      names.add(made);
    }
    expect(names.size).toBeGreaterThan(20);
  });

  it("guard even the ones that act only on the caller's own place", () => {
    for (const { name, body } of actions.filter((action) => OWN.includes(action.name))) expect(body, name).toMatch(/requireOperator\(/);
  });
});
