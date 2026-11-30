# Moving to the engine's current release line

Decided on 29 November 2026. The app moves from the engine commit it has been pinned to since it was
first written to the builder track's current work, which is the `releases/m4` branch of the engine. This is
the plan. Section 9 will record what each built slice changed from it.

## 1. Where the engine is

| | Commit | Date | What it is |
| --- | --- | --- | --- |
| This repository's pin | `1514212` | 2 November | The engine Mike was running when the API client was written |
| `main` | `d67836b` | 17 November | `v0.2.0` and five CI commits. Nothing has merged there since |
| `v0.3.0rc1` | `719378f` | 17 November | A release candidate on `releases/m4`. The project owner's local stack runs it |
| `releases/m4` | `4b900e4` | 29 November | The current work: 583 commits past `main` |

The organisation's fork has `main` and `releases/m4` at the same commits as upstream.

**We pin `4b900e4`.** It is a commit, not the branch, so nothing moves until we move it. The branch is
still changing: six fix pull requests were open against it on the day this was written, one of them a
breaking change to query names. Expect to move the pin again when `v0.3.0` is tagged, and treat that as a
small follow-up, not part of this work.

## 2. What changes on the wire

Compared from the engine's own `docs/generated/openapi.json` at the two commits: 31 operations become 54,
with 40 added, 17 removed and 20 schemas changed. The engine itself serves two more than that file
(`docs/research/engine.md` 0.2).

### 2.1 Routes the app calls

| What the app does | Today | At `4b900e4` | Where |
| --- | --- | --- | --- |
| Run a job | `POST /v1/jobs` | unchanged | `live/engine.ts` |
| Chat | `POST /v1/chat/completions` | unchanged | `live/engine.ts` |
| Offerings | `GET /v1/offerings` | unchanged | `live/engine.ts` |
| A person's balance | `GET /v1/allowance?actor_id=` | unchanged | `provider/batteries.ts` |
| Job history | `GET /v1/jobs` | unchanged route. `Job` has `tenant_id` and `started_at`, and no `application_id` | `operator/live.ts`, `builder-access.ts`, `doctor.ts` |
| Cost summary | `GET /v1/costs/summary` | unchanged | `operator/live.ts` |
| Runners | `GET /v1/runners?app=` | same route, new shape (2.2) | `operator/live.ts` |
| Known people | `GET /v1/admin/actors` | `GET /v1/clearinghouse/actors` | `operator/live.ts` |
| List keys | `GET /v1/admin/keys` | `GET /v1/keys` | `operator/live.ts` |
| Issue a key | `POST /v1/admin/keys` | `POST /v1/keys`, which needs `tenant_id` | `operator/live.ts`, used at sign-in by `builder-access.ts` |
| Revoke a key | `POST /v1/admin/keys/{id}/revoke` | `POST /v1/keys/{id}/revoke` | `operator/live.ts` |
| Read a person's allocation | `GET /v1/admin/applications/{app}/actors/{actor}/allocation` | `GET /v1/clearinghouse/actors/{actor}/allocation`, which also carries the allowance | `provider/batteries.ts` |
| Give a person an allocation | `POST` on the same path | `POST /v1/clearinghouse/actors/{actor}/allocation` with `AllotBody` | `provider/batteries.ts` |
| Add to a person's allocation | `POST .../allocation/fund` | `POST .../allocation/top-up` | `provider/batteries.ts` |
| Pause or resume a person | `POST .../allocation/status` | `POST /v1/clearinghouse/actors/{actor}/allocation/status` | `operator/live.ts` |
| List grants | `GET /v1/admin/grants` | `GET /v1/clearinghouse/grant` (one grant, the tenant's) | `provider/batteries.ts`, `doctor.ts` |
| Create a grant | `POST /v1/admin/grants` | gone. A tenant has one grant, made when the tenant is onboarded | `provider/batteries.ts` |
| Fund a grant | `POST /v1/admin/grant/fund` | `POST /v1/clearinghouse/tenants/{tenant}/grant/top-up`, for a clearinghouse admin only | `provider/batteries.ts` |

### 2.2 Shapes

- **`Runner`** gains `price_info` (`price`, `price_usd`, `unit`, `currency`) and `capacity_used`, and loses
  `runner_id`, `rate` and `rate_error`.
- **`application_id` is `tenant_id`** on `Job`, `AccessKey`, `KnownActor`, `Session`, `Reconciliation` and
  the key bodies. The app names it in about 45 places, most of them mocks and types.
- **`KnownActor`** has `allotted` in place of `provisioned`.
- **`EngineHealth`** gains `role`, `queued_jobs`, `oldest_queued_s` and `cost_sync_set_aside`, and loses
  `allocation_mode`.
- **`ResultRef`** gains `expires_at`.

### 2.3 Ideas that changed, not only names

- **Tenants.** An application is now a tenant. An instance is one tenant.
- **One grant per tenant.** The console's Grants page lists grants, creates them and funds them, and the
  New accounts sheet picks one. With one grant per tenant there is nothing to list or pick. The page
  becomes the tenant's grant: its total, what is unallocated, what is spent, and a top-up.
- **Four kinds of credential.** `actor`, `auditor`, `tenant_admin` and `clearinghouse_admin`. Ours map as
  below. The fourth is new to us.

  | Ours | Engine kind | Used for |
  | --- | --- | --- |
  | A person's builder key | `actor` | Their own jobs and balance |
  | `ENGINE_READER_TOKEN` | `auditor` | Every console read |
  | `ENGINE_ADMIN_TOKEN` | `tenant_admin` | Keys and allocations inside the tenant, at sign-in and in the console |
  | `ENGINE_CLEARINGHOUSE_TOKEN` (new, optional) | `clearinghouse_admin` | Topping up the instance's grant from the console. Onboarding the tenant stays a setup step on the host |

- **Two listeners.** The engine can serve a clearinghouse admin on a private address only, so a leaked
  key of that kind cannot spend the wallet from the public one. Its docs say self-hosted payments runs
  this way.

## 3. Decisions to make before the code

| # | Question | Recommendation |
| --- | --- | --- |
| D1 | Can an operator top up the instance's grant from the console? | Yes. It needs a clearinghouse admin key, so the app takes one as an optional fourth variable, `ENGINE_CLEARINGHOUSE_TOKEN`, held server-side like the other two and used for this one action only. Only an Owner may do it, with a confirmation that states the amount. Where the engine runs two listeners, the app reaches the private one over the bundle's own network (`ENGINE_PRIVATE_URL`). Without the variable the console shows the grant and the `./livepeer` command that tops it up. Changed on 29 November 2026: the first draft kept this key out of the app, and the project owner asked for the console to keep the action |
| D2 | What happens to the Grants page and the New accounts choice? | The page shows the one grant. New accounts keep only "what each new person starts with". `payments.newAccounts.grantId` is dropped from the config schema, with a migration note |
| D3 | Where does the tenant id come from? | From the admin key, if the engine reports a tenant admin's own tenant. That is not verified yet (section 7). If it does not, one new variable, `ENGINE_TENANT_ID`. Either way the `default` fallback goes |
| D4 | Do we adopt what is new (cancelling a job, queue health, the wallet report, async jobs)? | Not here. This work is a like-for-like move. Each of those is its own slice afterwards, and async jobs is the one that matters most |

D1 and D2 change what an operator can do in the console, so they are the project owner's to confirm.

## 4. What changes in deployment

| | Today | At `4b900e4` (from its `deploy/dev-stack`) |
| --- | --- | --- |
| Engine | `1514212` | `4b900e4` |
| `livepeer/node` (signer) | `406b248` | `eee09c4` |
| Clearinghouse Batteries | `ca09e47` | `03bc9fb` |
| Discovery | `lpb discovery` from the engine image, with a list of addresses | `livepeer-discovery` from the node image, with a `discovery.toml` |

- `release.config.json` takes the three pins.
- `deploy/compose.yaml`, `deploy/images/docker-bake.hcl` and `.railway/railway.ts` run discovery from the
  node image. On Railway that means `livepeer-paid` grows a second entry point or discovery gets a small
  image of its own. To be settled in the slice.
- `deploy/config/` takes the engine's current `clearinghouse.toml`, `signer.toml` and `discovery.toml`. The
  engine's `v0.2.1` exists because the newer payment provider needed different bind settings, so these
  are not optional.
- `deploy/images/paid/entrypoint.sh` follows whatever the credentials file needs at the new pin.
- The engine now has `deploy/clearinghouse` and `deploy/enterprise` of its own. Read both before touching
  ours. Mike also had a Railway setup that an upstream commit moved out of the engine.

## 5. Slices

Each is a commit, and the whole is one pull request, because a half-moved API client does not work
against either engine.

1. **Types and mocks.** The shapes in 2.2, in `operator/types.ts`, `types.ts` and the mocks. Tests pass in
   mock-only mode.
2. **Reads.** The read routes in 2.1, checked against a running engine at the pin.
3. **Writes.** Keys, allocations and status. Sign-in provisioning in `builder-access.ts`.
4. **Grants.** The provider's `budgets` functions, the Grants page, the New accounts sheet, the config
   schema, `./livepeer doctor`, and the mobile apps where they show any of it (`mobile:generate`).
5. **Deployment.** Section 4, with the image build run locally.
6. **Docs.** `docs/data-sources.md`, `docs/ui-actions.md`, `docs/research/engine.md` section 0,
   `docs/engine-requests.md` (close Q5, add what section 7 raises), `AGENTS.md` and the runbook.

Screens that change (Grants, New accounts, a person's page, System) get screenshots in dark and light and
at mobile width, reviewed against `docs/design-brief.md`.

## 6. How it gets checked

- **Mock-only.** `pnpm typecheck`, `pnpm test`, `pnpm build`.
- **A real engine, read-only.** The project owner's local stack runs `v0.3.0rc1`, which is 419 commits
  behind the pin, so it is close but not the same. For shapes that matter, start the pinned engine image
  locally and call its GET routes. No job is run.
- **Writes.** Issuing a key and allotting to a test actor change the engine's records and the second one
  commits real allowance. Ask the project owner before each kind of write is tried the first time.
- **A paid job.** Not without asking.

## 7. Open questions for Mike

- Is `4b900e4` a reasonable place to pin, or is there a commit on `releases/m4` he would rather we take?
- When is `v0.3.0` expected, and what on the branch is still likely to break?
- Does a tenant admin key report its own tenant, so D3 holds without a new variable?
- Is topping up a tenant's grant meant to stay a clearinghouse admin's act on the private listener (D1)?
- Does the engine now publish images, or do we keep building it (R6)?
- An instance could make several grants before, to keep separate pools of funding with their own names
  and totals, and choose which one new accounts draw from. A tenant now has exactly one. Is a second
  pool inside one tenant planned, or is a second tenant the intended way to get one? The project owner
  expects an instance's owner to be able to make grants.

## 8. What this does not do

- Async jobs, stored results and sessions. They are the reason to be on this line, and each is its own
  piece of work after the move.
- A hosted signer. `docs/railway.md` covers where that stands.
- The first paid job on Railway. It follows this, with a funded key.

## 9. Built so far

**The API client, the console and the native apps (29 November 2026).**

- Types, mocks, reads and writes are on the routes and shapes of section 2. `pnpm typecheck` and
  `pnpm test` pass in mock-only mode, the iOS unit tests pass (78) and the Android unit tests pass.
- **Departures from the plan.**
  - D2 kept the config. `payments.newAccounts.grantId` stays, because the provider interface still
    models several grants, which is PymtHouse's shape. With Clearinghouse Batteries the list has one
    grant, whose id is the tenant's.
  - D3 needed no variable. The tenant is read from `GET /v1/clearinghouse/grant` with the reader token
    and remembered, so issuing a key can name it.
  - The console issues builder and reader keys only. A tenant admin cannot issue another admin key, so
    the "Admin" choice is gone from the Keys page. A read-only key goes to `POST /v1/clearinghouse/keys`.
  - Revoking a key answers with nothing now, so the console reads the key back to show when it was
    revoked.
  - `./livepeer doctor` and the System page can no longer tell an admin key from a reader key with a
    read: the tenant's own routes answer both. They do tell either from a builder key or a clearinghouse
    admin key, which are refused. A route that says what kind a token is would fix that (section 7).
  - A person's page on the phones no longer shows "Application", and System shows the engine's role
    where it showed the allocation mode.
- The fixtures in `docs/mobile/fixtures/` were changed to the new field names by hand, not captured
  again. They match what the mocks return.

**Deployment (29 November 2026).**

- The three pins moved. `deploy/config/` has the engine's current bind settings and a `discovery.toml`
  in place of the list of addresses. Compose runs discovery from the signer's image. The image build
  has a fourth image, `livepeer-discovery`, with the list built in, and the Railway file runs it.
- `LPB_BATTERIES_OPERATOR_TOKEN` is `LPB_BATTERIES_GRANTS_TOKEN`, and the engine has no allocation mode
  to set.
- `docker compose config`, `docker buildx bake --print` and `railway config plan` accept all of it.
  Nothing has been started at the new pins.

**A running engine at the pin (29 November 2026).**

- The engine, payment and discovery images build at the new pins. Started locally, the payment provider
  and discovery accept the new bind settings, and the engine reports ready with 28 offerings read from
  the network through discovery. No signer was started and no job was run.
- The API client was run against that engine, on a throwaway tenant: every read in section 2.1, and
  giving a person an allowance, topping it up, issuing a builder key and a reader key, pausing and
  resuming, revoking a key, and topping up the grant with the clearinghouse admin key. All of it worked
  as the types say. The amounts were bookkeeping in a local payment provider with no wallet behind it.
- The console was opened against it. System's checks pass, Grants shows the one grant with no way to
  make another, and Keys lists the tenant's keys.
- **`./livepeer connect-engine`** does the four steps an engine needs before an instance can use it, and
  writes the keys to `.env` without printing them. Tried against that engine: a first run, a second run
  that changes nothing, a run after the instance's two keys were lost, a wrong kind of token, and an
  engine that is down.
  - An engine issues its first admin key once and refuses to issue another that way. So the command
    always keeps it: in `.env`, or with `--host-top-up` in `.env.clearinghouse-admin`.
  - A run after the keys were lost issues new ones and leaves the old ones valid. Revoke them on the Keys
    page.
  - Its own bootstrap step, which asks the bundle's engine through Compose, was not run: the test engine
    was started by hand and the key was passed with `--admin-token-stdin`.

**Still to do.**

- Start the whole `network` profile with `./livepeer setup --network`, with a real keystore, and run
  `connect-engine` through Compose.
- Screenshot files for `docs/screenshots/`. The changed screens were looked at in a browser in the dark
  theme at desktop width only.
- `docs/research/engine.md` was rewritten for the new line on 29 November 2026, from a throwaway engine at
  the pin. Its section 9 item 13 is a fault in our client that the rewrite found.

**Worth knowing for later.** The engine now has a `work` role that pays through a clearinghouse someone
else runs (`LPB_CLEARINGHOUSE_URL`, a tenant admin key and a tenant id). An instance set up that way runs
no signer and holds no wallet. That is the hosted-signer path `docs/railway.md` was waiting for, and it is
the engine's own.

## Sources

- The engine's `docs/generated/openapi.json` at `1514212` and `4b900e4`, compared operation by operation.
- Its `docs/contracts/access.md` and `deploy/dev-stack/compose.yaml` at `4b900e4`.
- This repository's `packages/api-client/src`, searched for every `/v1/` route and every
  `application_id`.
