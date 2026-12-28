/**
 * Takes a customer's credit back when their payment is refunded or disputed, and returns it when that is undone.
 *
 * How much has gone back is asked of Stripe each time, never read from its message, so messages can repeat or come in any order. What of it
 * isn't accounted for yet is written down as a step, and steps are carried out one at a time.
 *
 * The clearinghouse can add to an account's credit and end it, and has no way to take part of it (R16 in docs/engine-requests.md). So
 * a take ends the credit, which returns what is left to the tenant's funds, and gives the account anew what it should keep:
 *
 *   due → planned   what the account keeps is written down, before anything is ended
 *       → done      its credit was ended, and given anew under one reference
 *       → needs_person   the clearinghouse refused (`main.ts retry`)
 *
 * A worker that stops halfway leaves the plan, and the next one carries it out. Nobody's credit goes below nothing: what a
 * customer has already spent is the tenant's loss.
 */
import { BATCH, FIRST_WAIT_MS, waitAfter, type Credit, type Log } from "./credit";
import { ADD_TIMEOUT_MS, EngineUnreachable, type AddResult, type Engine } from "./engine";
import type { PaymentKey, ReversalKey, ReversalPatch, ReversalRow, Store } from "./store";
import type { Payments } from "./stripe";

/** Longer than everything one step asks the engine, each waited for in full. */
export const STEP_LEASE_MS = 4 * ADD_TIMEOUT_MS + 25_000;

export interface ReversalDeps {
  store: Store;
  engine: Pick<Engine, "addCredit" | "creditOf" | "endCredit" | "allotCredit" | "pauseCredit">;
  payments: Pick<Payments, "paidWith" | "givenBack">;
  credit: Pick<Credit, "credit">;
  livemode: boolean;
  now?: () => Date;
  log: Log;
}

/** The clearinghouse keeps every reference for good, so how this is written can never change. */
export const reversalRef = ({ livemode, paymentIntentId, step }: ReversalKey): string => `customer-reversal:v1:${livemode ? "live" : "sbx"}:platform:${paymentIntentId}:${step}`;

const least = (a: bigint, b: bigint) => (a < b ? a : b);
const net = (steps: ReversalRow[], of: "owedUsdMicros" | "movedUsdMicros") => steps.reduce((sum, step) => sum + (step.kind === "take" ? step[of] : -step[of]), 0n);

export function createReversal({ store, engine, payments, credit, livemode, log, now = () => new Date() }: ReversalDeps) {
  const later = (ms: number) => new Date(now().getTime() + ms);
  const aboutOf = (row: ReversalRow) => ({ payment: row.paymentIntentId, tenant: row.tenantId, step: row.step });
  const release = { leaseExpiresAt: null } as const;

  const finish = async (row: ReversalRow, patch: ReversalPatch = {}) => {
    const done = await store.moveReversal(row, { ...patch, state: "done", lastError: null, nextAttemptAt: null, ...release }, now());
    if (done) log("info", done.kind === "take" ? "credit taken back" : "credit returned", { ...aboutOf(done), owed_usd_micros: String(done.owedUsdMicros), moved_usd_micros: String(done.movedUsdMicros) });
    return done;
  };
  /** Somebody else has this account for now. That is nobody's failure, so it isn't waited for any longer than usual. */
  const wait = (row: ReversalRow) => store.moveReversal(row, { nextAttemptAt: later(FIRST_WAIT_MS), ...release }, now());
  const failed = async (row: ReversalRow, result: Exclude<AddResult, { kind: "added" }>) => {
    const attempts = row.attempts + 1;
    if (result.kind === "later") {
      log("error", "refund or dispute not settled yet, and will be tried again", { ...aboutOf(row), attempts, reason: result.detail });
      return store.moveReversal(row, { attempts, lastError: result.detail, nextAttemptAt: later(waitAfter(attempts)), ...release }, now());
    }
    log("error", "REFUND OR DISPUTE REFUSED BY THE CLEARINGHOUSE: a person has to look at it", { ...aboutOf(row), reason: result.detail });
    return store.moveReversal(row, { state: "needs_person", attempts, lastError: result.detail, nextAttemptAt: null, ...release }, now());
  };

  const take = async (row: ReversalRow): Promise<ReversalRow | null> => {
    const { tenantId, accountId } = row;
    const current = await engine.creditOf(tenantId, accountId);
    let planned = row;
    // Until the credit it was made for is ended, a plan can be made again from what is left now.
    if (row.state === "due" || (current?.allocationId === row.allocationId && current?.state !== "revoked")) {
      if (!current || current.state === "revoked" || current.leftUsdMicros === 0n) return finish(row, { movedUsdMicros: 0n });
      // Given anew from here, it would come with a key that the engine running their jobs never sees.
      if (current.keptElsewhere) return failed(row, { kind: "refused", detail: "Another engine holds the key to this account's credit" });
      const moved = least(row.owedUsdMicros, current.leftUsdMicros);
      const written = await store.moveReversal(row, { state: "planned", movedUsdMicros: moved, allocationId: current.allocationId, leavesUsdMicros: current.leftUsdMicros - moved, label: current.label, paused: current.state === "paused" }, now());
      if (!written) return null;
      planned = written;
      const ended = await engine.endCredit(tenantId, accountId);
      if (ended.kind !== "added") return failed(planned, ended);
    }
    const leaves = planned.leavesUsdMicros ?? 0n;
    const given = await engine.allotCredit(tenantId, accountId, leaves, planned.label ?? "", reversalRef(planned));
    if (given.kind === "other") {
      // Whoever runs the instance gave them a new budget in between, so what they keep is added to that.
      const added: AddResult = leaves === 0n ? { kind: "added" } : await engine.addCredit(tenantId, accountId, leaves, `${reversalRef(planned)}:kept`);
      return added.kind === "added" ? finish(planned) : failed(planned, added);
    }
    if (given.kind !== "added") return failed(planned, given);
    const paused: AddResult = planned.paused ? await engine.pauseCredit(tenantId, accountId) : { kind: "added" };
    return paused.kind === "added" ? finish(planned) : failed(planned, paused);
  };

  const give = async (row: ReversalRow, before: ReversalRow[]): Promise<ReversalRow | null> => {
    // Never more than was really taken: what they had already spent, they have had.
    const amount = least(row.owedUsdMicros, net(before, "movedUsdMicros"));
    const added: AddResult = amount === 0n ? { kind: "added" } : await engine.addCredit(row.tenantId, row.accountId, amount, reversalRef(row));
    return added.kind === "added" ? finish(row, { movedUsdMicros: amount }) : failed(row, added);
  };

  const advance = async (key: ReversalKey): Promise<void> => {
    const row = await store.takeReversal(key, now(), later(STEP_LEASE_MS));
    if (!row) return;
    const payment = await store.get(row);
    const before = (await store.reversals(row)).filter(({ step }) => step < row.step);
    if (!payment || before.some(({ state }) => state !== "done")) return void (await wait(row));
    if (row.state === "due") {
      if (payment.state === "needs_person" && row.kind === "take" && net([...before, row], "owedUsdMicros") === payment.addsUsdMicros) {
        // It was never added, and all of it went back. If somebody is trying to add it again meanwhile, that comes first.
        const closed = await store.move(payment, { state: "refunded", lastError: null }, now());
        return void (await (closed ? finish(row) : wait(row)));
      }
      // Closed just above by a worker that stopped before it finished this step: none of its credit is there to take.
      if (payment.state === "refunded" && row.kind === "take") return void (await finish(row));
      if (payment.state === "refunded" && row.kind === "give") {
        await store.move(payment, { state: "needs_person", lastError: "Its refund didn't go through" }, now());
        return void (await finish(row));
      }
      // A payment whose adding isn't settled, for this account, could be added to the credit that this is about to end.
      if (!["added", "refunded"].includes(payment.state) || (await store.adding(row)) || (await store.reversing(row, now(), row))) return void (await wait(row));
    }
    try {
      await (row.kind === "take" ? take(row) : give(row, before));
    } catch (error) {
      if (!(error instanceof EngineUnreachable)) throw error;
      await failed(row, { kind: "later", detail: error.message });
    }
  };

  const settle = async (key: PaymentKey) => {
    for (const row of await store.reversals(key)) if (row.state === "due" || row.state === "planned") await advance(row);
  };

  return {
    /** Something was given back of this payment, or no longer is. Safe to call any number of times, and at once. */
    async notice(paymentIntentId: string): Promise<void> {
      const key = { livemode, paymentIntentId };
      let payment = await store.get(key);
      if (!payment) {
        // Stripe can tell of a refund before the payment: that is written down first, so that it isn't added later as if nothing had happened.
        const paid = await payments.paidWith(paymentIntentId);
        if (!paid) return;
        payment = await credit.credit(paid);
      }
      const { tenantId, accountId } = payment;
      if (accountId === null) {
        log("error", "PAYMENT FOR A TENANT'S OWN FUNDS REFUNDED OR DISPUTED: the clearinghouse can't take funds back, so a person has to look at it", { payment: paymentIntentId, tenant: tenantId });
        return;
      }
      for (;;) {
        // Read before Stripe is asked, so that a step written meanwhile stops this one instead of being counted twice.
        const steps = await store.reversals(key);
        const back = least(await payments.givenBack(key), payment.amountUsdMicros);
        const change = (payment.addsUsdMicros * back) / payment.amountUsdMicros - net(steps, "owedUsdMicros");
        if (change === 0n) break;
        const written = await store.addReversal({ ...key, step: steps.length + 1, tenantId, accountId, kind: change > 0n ? "take" : "give", owedUsdMicros: change > 0n ? change : -change }, now());
        if (written) break;
      }
      await settle(key);
    },
    async retryDue(): Promise<number> {
      const due = await store.reversalsDue(now(), BATCH);
      for (const key of due) await advance(key);
      return due.length;
    },
    /** A person's word to try a refused one again, once they have mended the reason. */
    async retry(key: PaymentKey): Promise<ReversalRow | null> {
      const stuck = (await store.reversals(key)).find(({ state }) => state === "needs_person");
      if (stuck) await store.moveReversal(stuck, { state: stuck.allocationId ? "planned" : "due", nextAttemptAt: now() }, now());
      await settle(key);
      return (await store.reversals(key)).at(-1) ?? null;
    },
  };
}

export type Reversal = ReturnType<typeof createReversal>;
