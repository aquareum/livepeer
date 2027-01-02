# Card payments

One small service, `apps/card-payments`, takes cards on Stripe's page for either of two things:

| Who pays | Whom | What it adds to | Set on the instance |
|---|---|---|---|
| **An instance's customers** (issue 182) | Whoever runs the instance | The customer's own credits | `CUSTOMER_PAYMENTS_URL` |
| **An instance's owner** (issues 180 and 181) | Whoever runs the clearinghouse, where that is somebody else | The instance's funds, on Funding | `CARD_PAYMENTS_URL` |

## Customers paying an instance

For someone who runs an instance that sells, with a clearinghouse and wallet of their own. **Money comes in through Stripe and goes
out as ETH, and nothing turns one into the other.** What customers pay lands in the owner's Stripe account. Jobs are paid for from the
owner's wallet, so they add ETH on Funding as before.

1. In **Settings › Plan and balance**, a customer presses **Add money**, chooses an amount and pays on Stripe's page.
2. They come back and see it on their balance, a few seconds later. If they close the page first, it is added all the same.

Where the owner chose to show customers credits (Settings › Selling, “What customers see”), the button is **Add credits** and the
balance is in credits. Amounts are held in credits either way, which is how the rest of this page counts them.

**The markup** (`pricing.markup.default` in the config, 1.3 to start with) is kept when credits are bought. The engine takes only the
network's price for a job, so a customer who pays $10 is given 1,000 credits, which are $7.69 of the network's work, and a job that
costs the network $1 takes 130 of them. It is one markup for every model, and `perApp` is not used on the network. Changing it
changes what every credit already held is worth in jobs: nobody's balance at the engine moves, but its figure in credits does.
Stripe's fee comes out of what is kept.

**Nothing is sold that can't be paid for.** Before Stripe's page opens, what would be added is checked against the engine's limit and
the wallet. If two people buy the last of it at once, the second one's credits wait and are added once there is ETH for them. Funding
shows what customers hold and what is free to sell. If the wallet later holds less than customers do, such as when the price of ETH falls,
Funding says so.

**Refunds and disputes are made in Stripe, and the credits follow.** Refund a payment there, all or part of it, and the same share of
its credits is taken back within seconds. A dispute takes them when Stripe takes the money, and winning it returns them. Credits already spent
can't be taken back: the balance stops at zero, and the owner bears the rest.

A new customer needs a balance to add to, so choose a **Starting budget** on Funding first.

### Turning it on

**With the Compose bundle,** run this in a terminal, once the instance runs real jobs:

```bash
./livepeer cards
```

It asks for one thing, your Stripe secret key, and checks it with Stripe. Then it turns selling on, starts the service and gives you a link
to buy credits. The key goes in `.env.card-payments`, beside `.env`, which only you can read and the app is never given. Run it again to
change the key, such as from a test key to a live one. `./livepeer cards status` says whether Stripe is connected and what came of
the payments so far; with `--json` it is for a script or an agent.

**On Railway,** `LIVEPEER_CARDS=1` adds the service, and the key is a variable on it (`docs/railway.md`, section 3).

**Anywhere else,** run the app's image with `node card-payments.cjs`, `MIGRATIONS_DIR=card-payments-migrations`, `CUSTOMERS_PAY=1` and the
variables below, and set `CUSTOMER_PAYMENTS_URL` on the app.

**A test key** charges nobody, and what its payments add is spent on real jobs, from the owner's wallet. Use one only while everyone who can sign in is
somebody you trust. **A live key** also needs `TAKE_REAL_PAYMENTS=1`, which the command writes once you have said yes.

**The webhook makes itself.** The service has Stripe send its messages to `WEBHOOK_URL`, which on an instance is
`https://<your site>/api/card-payments/webhook`: the app passes them on, so the service needs no address of its own. When a later version
listens for more, it updates the webhook when it starts, and one deleted or turned off at Stripe is put back within the hour. An instance with no https address has no webhook: a payment is
added when the customer comes back from Stripe's page, and a refund isn't noticed.

A webhook made by hand works too, with its signing secret in `STRIPE_WEBHOOK_SECRET`. The service adds the events it needs to it:
`checkout.session.completed`, `checkout.session.async_payment_succeeded`, `charge.refunded`, `refund.failed`,
`charge.dispute.funds_withdrawn`, `charge.dispute.funds_reinstated` and `charge.dispute.closed`.

`CUSTOMERS_PAY=1` is only for a service whose Stripe account belongs to the instance that sells. On a clearinghouse with several
instances the money would go to the wrong people, which is what issue 183 is for.

## An owner paying a clearinghouse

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
- **A customer's payment** is sent with the instance's admin token, and is added through
  `POST …/tenants/{id}/actors/{account}/allocation/top-up`, out of the instance's own funds.
- **What is believed.** The amount and the tenant are read from Stripe each time, never from the browser or from the
  message itself.
- **Whose messages are read** (`src/webhook.ts`). Stripe gives a webhook's signing secret once, and this service keeps no secrets, so the
  address it gives Stripe has a key in it, made from the Stripe key. A message without that key is refused. Someone who
  found it could make the service look a payment up again, and nothing more. Changing the Stripe key changes it.
- **When the engine doesn't answer.** The payment is tried again after 30 seconds, then a minute, then two, up to an
  hour, until it is added. The engine holds a reference for two minutes after an answer was lost, so that case takes about four.
- **A refund or a dispute** (`src/reversal.ts`). Stripe's message only says that something changed; how much has gone back is asked of
  Stripe. The clearinghouse can end an account's credit and has no way to take part of it (R16), so the credit is ended, which returns
  what is left to the instance's funds, and the account is given what it should keep. That amount is written down before anything is
  ended, so a service that stops halfway carries on where it was. Nobody is added to and taken from at the same moment. An account that
  was paused stays paused. While it happens, usually under a second, a job that asks for payment is refused. The account's
  spent figure starts again from zero; its jobs and their costs aren't touched.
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
| `STRIPE_SECRET_KEY` | A Stripe key, best a restricted one that may only write Checkout Sessions and Webhook Endpoints, and read Charges and Refunds, and Disputes. Without one the service starts, takes no payments and waits |
| `WEBHOOK_URL` | Where Stripe can reach this from the internet, over https. The service makes the webhook for it |
| `STRIPE_WEBHOOK_SECRET` | Only for a webhook made by hand: its signing secret |
| `TEST_PAYMENTS_ADD_FUNDS` | `1` to start with a Stripe test key where the Stripe account is a clearinghouse's. Test payments cost nothing, and what they add can pay for real jobs |
| `TAKE_REAL_PAYMENTS` | `1` to start with a live key |
| `CUSTOMERS_PAY` | `1` where the Stripe account is the instance's own and its customers pay here |
| `ENGINE_URL`, `ENGINE_PRIVATE_URL` | The clearinghouse's engine, and its private address where it has one |
| `ENGINE_CLEARINGHOUSE_TOKEN` | A clearinghouse admin key, the only kind that can add to a tenant's funds |
| `DATABASE_URL` | Its own database. Its table is made when it starts |
| `CARD_PAYMENT_MIN_USD`, `CARD_PAYMENT_MAX_USD` | The least and most at once. $5 and $1,000 |
| `PORT`, `MIGRATIONS_DIR` | 8095, and `migrations` in the folder it starts from |

`WEBHOOK_URL` is `https://<its address>/stripe/webhook`. Only that path has to be reachable from outside, and `/v1/card-payments`
from the instances whose owners pay.

On each instance, set `CARD_PAYMENTS_URL` to the service's address. Funding then adds money by card, and shows no ETH
and no wallet: those are the clearinghouse's own. The instance has to be at an https address, or on localhost.

`node dist/card-payments.cjs stuck` lists what was paid and not added yet, and refunds whose credit isn't settled. `retry <pi_…>` tries one
that was refused again, once the reason is mended.

## Seeing it without Stripe

`MOCK_ONLY=1 CARD_PAYMENTS_URL=http://sample.localhost corepack pnpm dev` shows Funding this way on sample data. There
is no page to pay on: the payment is there straight away. `CUSTOMER_PAYMENTS_URL` does the same for a customer's Plan page.

## What it doesn't do yet

- **Refunds of an owner's payment.** The clearinghouse can't take funds back from an instance (R16 in `docs/engine-requests.md`), so
  the service only logs that somebody has to look at it.
- **Showing refunds.** Customers see their balance fall and nothing that says why. Stripe emails them about the refund, if its settings
  say so.
- **Buy ETH.** Money paid by card doesn't become ETH. Whoever runs the clearinghouse has to keep enough in its wallet to pay for
  what has been added. For an owner's payment, unlike a customer's, nothing checks that.
- **Workspaces.** Credits are bought for a person's own account.
- **Email.** Nobody is written to when customers can't buy more. Funding says it.
- **Phones.** Nothing is bought in the iOS and Android apps.
- **Stripe's fee.** The whole payment is added, so the fee is the clearinghouse's to bear.
- **A list of past payments.** Stripe can email a receipt, if its settings say so.
- **An engine that only runs jobs.** One in its `work` role doesn't serve the routes Funding reads (R15).

## What was tested

On 28 December 2026 the built service ran on Postgres 16 with the engine's own code at the pinned commit, over the
engine's stand-in for the clearinghouse, and a stand-in for Stripe. The console ran against both. Ten copies of
Stripe's message at once, a message that never came, an engine that was away and an answer that was lost each added
the payment once.

The same day, customers' payments ran the same way: a customer bought credits in a real browser and saw them added, eleven copies of
one message added them once, and of two people who bought the last of the funds together, the second was given theirs once there were
more. **With Stripe itself, in test mode,** a customer bought credits in a browser, with the payment made through Stripe's API. Stripe's
own message, delivered ten times, added them once, and declined cards and an expired page added nothing. Later that day a
test purchase on a live instance on Railway went through Stripe's own page, its signed message and Clearinghouse Batteries, and the
customer's credits were added.

**Refunds and disputes** were tried the same day with Stripe in test mode, the engine at the pinned commit and Clearinghouse Batteries
itself (v0.0.4). A refund of part, the rest of it, one message delivered five times, a purchase after a refund, a dispute that
took the money and was then won, and a service killed between ending the credit and giving it anew all left the right balance, to the
millionth of a dollar, and the instance's funds added up. A refund that fails ran only in tests, and no job was running at the time.

**`./livepeer cards`** ran in a terminal against Stripe in test mode, with a stand-in for Docker: it refused a publishable key, took a secret
one, and the service made its own webhook at Stripe with all seven events. No message has come through such a webhook from Stripe yet.

The Compose service hasn't been started, and the wallet check ran only in tests.
