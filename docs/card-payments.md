# Card payments

An owner adds money to their clearinghouse funds with a card, on the console's Funding page. This is the first of
two steps (issues 180 and 181). The second is an instance's customers paying it by card (issue 182).

## What happens

1. On **Funding**, the owner presses **Add money**, chooses an amount and goes to Stripe's page. Card details are
   typed there and never reach the console or this service.
2. They come back to Funding, which says "Adding your money" and then "Your money was added". This takes a few seconds.
3. If they close the page before coming back, the money is added all the same.

## How it is built

`apps/card-payments` is a small service that runs **beside the clearinghouse**, and belongs to whoever runs that. It is
apart from the console, which holds no Stripe key, and from the engine and Clearinghouse Batteries, which know nothing
of cards. It may move into one of them later, so it keeps as little as it can.

| Who | Keeps |
|---|---|
| Clearinghouse Batteries, through the engine | Every balance, and every reference it has added money under, for good |
| Stripe | The card, the payment, the receipt |
| This service | One row per payment: which it is, whose, how much, and whether it has been added yet |

```
console ──reader token──▶ card-payments ──▶ Stripe's page
                              ▲      │
        Stripe's signed message      └──clearinghouse token──▶ engine: POST …/tenants/{id}/grant/top-up
```

- **Who is asking.** The console sends its reader token. The service gives it to the engine's
  `GET /v1/clearinghouse/grant`, which answers with the tenant it belongs to. Nobody names a tenant themselves.
- **Added once.** A payment is written down first, then added under a reference made from Stripe's payment id. The
  clearinghouse keeps each reference and adds it once, so Stripe's message, the payer coming back and any retry can
  all happen, in any order.
- **What is believed.** The amount and the tenant are read from Stripe each time, never from the browser or from the
  message itself.
- **When the engine doesn't answer.** The payment is tried again after 30 seconds, then a minute, then two, up to an
  hour, until it is added. The engine holds a reference for two minutes after an answer was lost, so that case takes about four.
- **When the clearinghouse refuses.** The payment is left for a person. The payer is told not to pay again, and given
  the payment's id to pass on.

Adding a payment once, the retries and the states are reworked from PymtHouse's code, with its author's permission.
The files say so.

## Running it

It needs Node 22 or later and a Postgres database of its own, not the engine's or an instance's.

```
corepack pnpm --filter @livepeer/card-payments build
corepack pnpm --filter @livepeer/card-payments start     # reads apps/card-payments/.env, if there is one
```

| Variable | |
|---|---|
| `STRIPE_SECRET_KEY` | A Stripe key, best a restricted one that may only write Checkout Sessions |
| `STRIPE_WEBHOOK_SECRET` | The signing secret of the webhook below |
| `TEST_PAYMENTS_ADD_FUNDS` | `1` to start with a Stripe test key. Test payments cost nothing, and what they add can pay for real jobs |
| `TAKE_REAL_PAYMENTS` | `1` to start with a live key |
| `ENGINE_URL`, `ENGINE_PRIVATE_URL` | The clearinghouse's engine, and its private address where it has one |
| `ENGINE_CLEARINGHOUSE_TOKEN` | A clearinghouse admin key, the only kind that can add to a tenant's funds |
| `DATABASE_URL` | Its own database. Its table is made when it starts |
| `CARD_PAYMENT_MIN_USD`, `CARD_PAYMENT_MAX_USD` | The least and most at once. $5 and $1,000 |
| `PORT`, `MIGRATIONS_DIR` | 8095, and `migrations` in the folder it starts from |

In Stripe, add a webhook to `https://<its address>/stripe/webhook` for `checkout.session.completed` and
`checkout.session.async_payment_succeeded`. Only that path has to be reachable from outside, and `/v1/card-payments`
from the instances whose owners pay.

On each instance, set `CARD_PAYMENTS_URL` to the service's address. Funding then adds money by card, and shows no ETH
and no wallet: those are the clearinghouse's own. The instance has to be at an https address, or on localhost.

`node dist/card-payments.cjs stuck` lists what was paid and not added yet, and `retry <pi_…>` tries one that was
refused again, once the reason is mended.

## Seeing it without Stripe

`MOCK_ONLY=1 CARD_PAYMENTS_URL=http://sample.localhost corepack pnpm dev` shows Funding this way on sample data. There
is no page to pay on: the payment is there straight away.

## What it doesn't do yet

- **Refunds and disputes.** Refunding in Stripe doesn't take the money back from the funds. The clearinghouse can't
  take back part of a balance today: R16 in `docs/engine-requests.md`.
- **Check the wallet.** Money paid by card doesn't become ETH. Whoever runs the clearinghouse has to keep enough in its
  wallet to pay for what has been added.
- **Stripe's fee.** The whole payment is added, so the fee is the clearinghouse's to bear.
- **A list of past payments.** Stripe can email a receipt, if its settings say so.
- **An engine that only runs jobs.** One in its `work` role doesn't serve the routes Funding reads (R15).
- **A published image.** It is built from source.

## What was tested

On 28 December 2026 the built service ran on Postgres 16 with the engine's own code at the pinned commit, over the
engine's stand-in for the clearinghouse, and a stand-in for Stripe. The console ran against both. Ten copies of
Stripe's message at once, a message that never came, an engine that was away and an answer that was lost each added
the payment once. **Stripe itself hasn't been tried,** nor Clearinghouse Batteries: no key was at hand.
