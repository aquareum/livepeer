# PymtHouse payments and engine credentials

Plan for selling credit through PymtHouse (`payments.provider: "pymthouse"`), written before the change. It
replaces the earlier `feat/pymthouse-provider` branch, whose model PymtHouse no longer has.

## What PymtHouse does now

PymtHouse fronts an M4 clearinghouse. Since PymtHouse #633 (docs/adr-owner-tenants.md in PymtHouse):

- Each app owner has one M4 tenant per Stripe plane. Every user of the app is a PymtHouse end user with an
  allocation in that tenant, under PymtHouse's own actor id (`eu_…`). PymtHouse allots it through
  the router (a builder-core work engine serving every owner's tenant) and registers it as the person's payment
  route.
- Signing in at PymtHouse doesn't make a person a user of the app. The app registers them with its M2M client:
  `POST /api/v1/apps/{client_id}/users` with their id, which needs `users:write`. Registering someone again
  changes nothing, and someone deactivated at PymtHouse stays deactivated.
- An app's M2M client mints a **router token** for an active user of the app: `client_credentials` with
  `resource=<router audience>` and `external_user_id=<the person's id>`. It is an RFC 9068 access token of at
  most an hour, whose subject is the person's actor and whose `tenant_id` is the owner's tenant. The router
  takes it as the person's credential: jobs run with it are paid from their allocation, and `GET /v1/allowance`
  with it answers that allocation.
- A purchase is a Stripe Checkout made by `POST /api/v1/apps/{client_id}/billing/wallet/top-up` with the M2M
  client. Once it is paid, PymtHouse funds the owner's grant and the person's allocation, whether or not this
  app is running.

So the credit a person buys is spent only by calls made with their router token. A builder key made by this
instance (`lpk_…`) spends another allocation, so a PymtHouse instance must not use one.

## The problem in this app

A person's engine credential was a long-lived builder key, made at sign-in and carried with them: sealed into
the session cookie and into device sessions, and read back from the builder-key store for background work. A
router token lives for minutes, so it cannot be carried that way.

## Design

### Engine credentials are looked up by person, never carried

`apps/web/lib/engine-credentials` is the one place that answers "what does this person send to the engine":

```ts
interface EngineCredentials {
  /** At sign-in: make whatever the person's later calls need. Never fails the sign-in. */
  prepare(person: { userId: string }): Promise<void>;
  /** The bearer to send for them now, or null when the instance has none for them. */
  tokenFor(userId: string): Promise<string | null>;
  /** On account deletion. */
  forget(userId: string): Promise<void>;
}
```

- **Builder keys** (`batteries`): `prepare` makes the key (`builderKeyFor`), `tokenFor` reads the kept key
  (`keptBuilderKey`), `forget` revokes it. Development's `BUILDER_API_KEY` shortcut stays here.
- **Router tokens** (`pymthouse`): `tokenFor` mints with the M2M client and keeps the token in memory until a
  minute before it expires. `prepare` registers the person with PymtHouse, then mints once, which also allots
  them and registers their route. If registering is refused it is logged and the token is still asked for, since
  an earlier sign-in may have registered them. `forget` drops the cached token.
- **None** (mock, or no engine): every answer is null.

Callers stop carrying the key:

- The session cookie and device sessions no longer hold a key. `Session.builderKey` and the device stores'
  sealed key go. The `builder_key_sealed` columns stay for one release, unwritten, so a rollback still reads.
- `apiFor` resolves the person's credential itself for an `offered` client with a person. The `builderKey`
  parameter goes.
- Background generation rounds read `tokenFor` instead of `keptBuilderKey`.
- The API client's option is renamed `builderKey` → `engineToken`: it is whichever bearer the person's engine
  takes. Balance (`GET /v1/allowance`), jobs and media already use it, so a router token makes them all read
  and spend the person's PymtHouse allocation with no other change.

### Buying credit can leave the app

Ported from `feat/pymthouse-provider` (`65d0a81`, `2a8b6ad`) onto the current API, which now takes an
operation reference for each purchase:

- `PaymentProvider.budgets.purchase({ accountId, price, credit, returnTo, operationRef })` answers
  `{ status: "completed", allocation }` or `{ status: "redirect", url }`. The mock and Batteries add credit at
  once through `topUpAllocation`, as before.
- `buyCreditPack` and `buyCredits` take a `CheckoutReturn` and answer a `PurchaseResult`. The plan page goes to
  the payment page, and on return says the credit is on its way and reads the balance a few times until it
  lands (`credit-arrival`).

### The PymtHouse provider

`createPymthouseProvider` in `@livepeer/api-client`:

- `purchase`: a top-up Checkout for `externalUserId = accountId`, the person's OIDC subject. PymtHouse allots
  and routes a person who has no route yet. Its refusals (`tenant_unbound`, `clearinghouse_unavailable`, an
  unready merchant account) are shown as they are.
- `getAllocation(accountId)`: the router's `GET /v1/allowance` with the person's router token.
- Packs and the top-up range come from the instance config (`payments.pymthouse`). PymtHouse credits what is
  paid, so a pack's credits are its price at the instance's rate.
- `usage`: the person's jobs and what each took from their allocation, read from the router with their router
  token (`GET /v1/jobs`, `GET /v1/costs/projections`, `GET /v1/costs/summary`). A job's credits are its wholesale
  cost at the instance's rate, the same rate the balance is shown at, so usage and balance agree. Pending costs,
  which can still grow, are listed but not counted as spent.
- `paymentMethods`: the person's cards on the app's Stripe account, through PymtHouse's
  `/api/v1/apps/{app}/users/{person}/payment-methods` (list, a setup-only Checkout to add one, make default,
  remove). Adding a card charges nothing; buying credit still pays on a top-up Checkout.
- Grants, operator top-ups and provisioning are PymtHouse's, so they are unsupported here.
- Plans, allowances and users are off (`features`), so no sample plan is shown. Identity and workspaces stay on
  the mock, in PymtHouse's shape, as on every other instance; workspaces are off.

### What PymtHouse's Builder API doesn't give an M4 app yet

PymtHouse's subscription, allowance, `usage/balance`, `billing/wallet` balance and `billing/state` reads all come
from OpenMeter and don't see the M4 allocation, so this app reads none of them: the balance and usage come from
the router instead. Subscriptions and plan changes, invoices for top-ups, and automatic top-ups for M4 apps wait
on PymtHouse.

Configuration (`.env.example`):

| Variable | |
| --- | --- |
| `PYMTHOUSE_URL` | PymtHouse's origin, the OIDC issuer's host |
| `PYMTHOUSE_CLIENT_ID` | The app's id at PymtHouse (`app_…`), which names it in Builder API paths |
| `PYMTHOUSE_M2M_CLIENT_ID`, `PYMTHOUSE_CLIENT_SECRET` | The app's M2M client (`m2m_…`) and its secret |
| `PYMTHOUSE_ROUTER_AUDIENCE` | The router's token audience (PymtHouse's `ROUTER_TOKEN_AUDIENCE`) |

`engine.url` (or `ENGINE_URL`) is the router. `ENGINE_ADMIN_TOKEN` is not used by a PymtHouse instance.

## Limits

- Only a sign-in registers a person, so someone holding a session from before this was built has to sign in
  again before they can spend.
- Each registered person takes a place under the app's user limit at PymtHouse. Where PymtHouse enforces the
  limit, someone new who signs in once it is reached gets a session but no router token, so nothing paid runs
  for them. The log says `this sign-in is not registered with PymtHouse` and why.
- The app owner signing in to their own app is PymtHouse's owner, not an end user: their token spends the
  owner's allocation, and PymtHouse refuses them a merchant top-up. Test purchases with another account.
- PymtHouse's displayed-balance conversion (markup and margin, its slice 5) isn't built, so the balance is the
  allocation's available amount at the instance's rate.
- Failed generations are not refunded on a PymtHouse instance: the refund adds to an allocation with the
  admin token, which only Batteries has here.
