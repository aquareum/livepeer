# Engine research: livepeer-builder at `4b900e4`

Reference for the livepeer API client. Rewritten on 29 November 2026 for the engine commit this repository
pins in `release.config.json`, `4b900e4` on `releases/m4`. The first version, written on 17 November against
`1514212` and `d67836b`, is in git history (`git log -- docs/research/engine.md`). `docs/engine-m4.md` is the
record of the move between them.

How each thing here is known:

- **Recorded.** A throwaway engine built from the pin, with the payment provider (`03bc9fb`) and discovery
  (`eee09c4`) it is paired with, ran on this machine on 29 November. It had no signer and no wallet. Every GET
  was called with every kind of credential, and the key, allotment, grant, cancel and async-submit writes
  were exercised on throwaway tenants. **No job reached a runner.** Marked **recorded**.
- **Source.** The engine's own files at the pin, as `path` relative to its repository (`.reference/livepeer-builder-core`,
  read with `git show 4b900e4:<path>`). Anything not marked recorded is from here.
- **Live.** The project's Railway instance runs this commit with a signer. Only what its logs showed is
  used, and section 10 says what that was.

Sample values are real with ids shortened and orchestrator hosts replaced by `orch.example`. Tokens are never
shown.

---

## 0. Read this first

### 0.1 What is pinned

| | Commit | What it is |
| --- | --- | --- |
| Engine | `4b900e4` (`4b900e4ea16c5d62a55750d67f8338b5cfbdaac4`) | The head of `releases/m4` on 29 November. No tag points at it. `v0.3.0rc1` (`719378f`, 17 November) is an earlier point on the same branch |
| `livepeer/node` (signer, discovery) | `eee09c4` | v1.0.7 |
| Clearinghouse Batteries | `03bc9fb` | v0.0.3 |
| `main` | `d67836b` | `v0.2.0` and CI commits. Nothing has merged there since 17 November |

A build with no tags reports `0.0.1.dev1+g4b900e4ea` as its version. Check at run time that `GET /readyz` →
`version` ends in the pinned short SHA.

The pins have moved since: `release.config.json` has the current ones. On 26 December 2026 they are the engine's `4b1737f`
(just after v0.5.0), `livepeer/node` `9edd18d` (v1.0.14) and Batteries `c2a5aaa` (v0.0.4), which is the pair that engine
commit names for its own stacks.

### 0.2 The schema file at the pin is behind the engine

`docs/generated/openapi.json` at `4b900e4` has 54 operations and 52 schemas. The engine built from the same
commit serves **56 operations and 55 schemas**. The two extra routes are `GET /v1/clearinghouse/usage` and
`GET /v1/clearinghouse/tenants/{tenant_id}/usage`, with `UsagePage`, `UsageRow` and `SetAsideUsage`. Every
operation in the file is identical in the running engine. Generate types from a running engine's
`/openapi.json`, not from the file. Section 4 is.

### 0.3 "Reader token" and "admin token" are our names

| Ours | Engine kind | Variable |
| --- | --- | --- |
| Builder key | `actor` | the person's session |
| Reader token | `auditor` | `ENGINE_READER_TOKEN` |
| Admin token | `tenant_admin` | `ENGINE_ADMIN_TOKEN` |
| Clearinghouse token | `clearinghouse_admin` | `ENGINE_CLEARINGHOUSE_TOKEN`, optional |

All four are `lpk_…` keys and nothing in the token says which it is. Section 2.6 has a way to tell them apart.

### 0.4 What is new since the first version

Async jobs with stored results and cancel. Tenants in place of applications, one grant each. The admin routes
under `/v1/clearinghouse` and `/v1/keys`. Roles and an optional private listener. A payment clearinghouse
other engines can pay through. `per_application` allocation is gone. The engine no longer serves discovery.

---

## 1. What the engine is

"The shared builder engine for Livepeer. It discovers capabilities, runs paid jobs through the Python gateway
SDK, controls access, and reports network cost." It runs embedded in a Python backend or as a REST service
(`lpb serve`). Both run the same code. This repository uses the REST service only.

### 1.1 Responsibilities

| The engine does | The application does |
| --- | --- |
| Reads runners from a `/discovery` URL and serves them as offerings | Decides which apps its users see and what they are called |
| Runs a job: picks a runner, answers the 402 payment challenge through the signer, fails over, records every attempt | Authenticates its own users and maps each to an opaque `actor_id` |
| Queues async jobs and stores their results for a time | Keeps the files and the library |
| Issues and checks keys, or verifies an identity provider's JWTs | Owns names, emails, sign-up, login |
| Allots and tops up a budget per actor, on explicit commands | Decides who gets how much, and takes the customer's money |
| Reports **wholesale network cost** per job and reconciles it | Sets the **retail price** |

The engine never sees a customer, and never computes, stores or applies a retail price, margin or invoice
(`docs/contracts/payments.md`, "Wholesale and retail").

### 1.2 Components around it

```text
application ──REST──► engine ──GET /discovery──► livepeer-discovery (livepeer/node) ──► orchestrators
                        │──runner call + 402──► orchestrator / Live Runner
                        │──sign ticket──► remote signer (livepeer/node) ──webhook──► Batteries
                        └──management API, usage feed──► Batteries (clearinghouse-batteries)
```

### 1.3 Roles

`LPB_ROLE` says which half of the engine a deployment serves (`docs/RELIABILITY.md`, "Roles").

| Role | Who runs it | Serves | Needs |
| --- | --- | --- | --- |
| `both` (default, ours) | Someone who runs their own payments | Work routes and clearinghouse routes | Batteries, `LPB_SECRET_KEY`, a signer to pay |
| `work` | Someone who pays through another party's clearinghouse | Work routes. Every clearinghouse route is 404 | `LPB_CLEARINGHOUSE_URL`, `_TOKEN`, `_TENANT_ID`, `LPB_SECRET_KEY`, the clearinghouse's signer address. **No wallet and no Batteries** |
| `clearinghouse` | Someone who runs payments for many apps | Clearinghouse routes on two listeners. Runs no job | Batteries and its two tokens, `LPB_HTTP_PRIVATE_PORT`. No `LPB_SECRET_KEY` |

The app works against a `both` engine. Against a `work` engine it would lose known people, allocations, the
grant and read-only key issuing (the `/v1/clearinghouse` routes), which the console and sign-in use. Section 9
item 4.

### 1.4 Vocabulary

| Term | Meaning |
| --- | --- |
| **App** | The name a runner advertises, such as `media/ffmpeg-compose`. Names may contain `/` |
| **Runner** | One advertised endpoint serving an app: URL, orchestrator, capacity, price, mode |
| **Offering** | One app in one `(currency, unit)`: modes, cheapest and dearest rate, counts. No runner URL |
| **Capability**, **model** | Labels on a job request. Not resolved to anything |
| **Mode** (runner) | `single-shot` or `persistent`, as registered |
| **Mode** (job) | `immediate` or `async`. Streaming is a way of delivering an immediate job |
| **Job** | One unit of work for one actor against one app. `queued`, `running`, `succeeded`, `failed`, `uncertain` |
| **Attempt** | One runner call within a job |
| **Tenant** | One enterprise app's account. Its id **is** its grant's id. An instance of ours is one tenant |
| **Actor** | Whoever a job runs for: an opaque `actor_id` inside a tenant |
| **Grant** | The tenant's one prepaid budget, for life. Topped up, or paused, never closed |
| **Allocation** | A budget carved from the grant for one actor, with its own balance and payment key |
| **Allotment** | The explicit command that makes an allocation. It was called provisioning, and the failure kind `not_provisioned` keeps that name |
| **Payment key** (`lpg_…`) | The allocation's Batteries key, which the signer authorizes. A `both` engine stores it and never returns it |
| **Allowance** | An allocation's `granted`, `spent`, `available`. A cap that can overshoot |
| **Wallet** | The payer's on-chain deposit and reserve. No engine command moves it |
| **Cost class** | `delivered`, `failed_after_payment`, `uncertain`, `pending`. `unattributed` at reconciliation |
| **Billable** | The `delivered` attempts' fees only |
| **Usage** (measured) | Work in the app's own units, reported once by the application. Never cost |
| **Usage row** | One Batteries charge. Served at `/v1/clearinghouse/usage` |
| **`operation_ref`** | The caller's retry key. Required on every command that moves money or creates a credential |
| **Custody** | Who holds an allocation's payment key: `secret_store` (this engine) or `work_engine` (handed over) |
| **Reserved** | Defined, not built. Answers 501 |

---

## 2. Auth

### 2.1 Authentication

Every route needs a bearer except `/livez`, `/readyz`, `/v1/offerings`, `/openapi.json`, `/docs` and `/redoc`.
No credential, a bad one or a revoked one is 401 with `WWW-Authenticate: Bearer realm="livepeer-builder"`
(**recorded**: `{"error":"unknown or revoked key"}`). Keys are `lpk_` tokens, kept as a SHA-256 hash and shown
once. A bearer longer than 16 KiB is refused first. Revoking and rotating take effect at once: the old token
of a rotated key was 401 on the next call (**recorded**).

`LPB_AUTH` may be `jwt` or `jwt,api_keys`. With `jwt` alone the key routes are absent.

### 2.2 Kinds of credential

| Kind | What it is | Made by |
| --- | --- | --- |
| `actor` | One builder. Default permissions `discover`, `jobs.run`, `jobs.read`, `costs.read` | A tenant admin or clearinghouse admin, at `POST /v1/keys` |
| `auditor` | Reads every actor of one tenant, writes nothing | A tenant admin, at `POST /v1/clearinghouse/keys` or `POST /v1/keys` (both **recorded**) |
| `tenant_admin` | An admin of one tenant. Divides its grant, cannot enlarge it | Onboarding makes the first. Only a clearinghouse admin makes another |
| `clearinghouse_admin` | An admin of every tenant, with no tenant of its own | `lpb bootstrap-admin` makes the first, once. In the `both` role it can issue another at `POST /v1/keys` (**recorded**) |
| `service` | A trusted backend. Defined, not honoured | |

### 2.3 Policy

`services/policy.py`, `DefaultPolicy`:

- A clearinghouse admin may do everything, but not at a tenant's own routes, which are 403 for it (2.4).
- A tenant admin may do what an admin does **inside its tenant**. Never `admin.tenants` (onboard, list, top up
  a grant, pause a tenant), never cost sync, and never issue, rotate or revoke a `tenant_admin` or
  `clearinghouse_admin` key, its own included.
- An auditor may do `admin.read`, `discover`, `jobs.read`, `costs.read`, `events.read` in its tenant.
- Everyone else needs the permission and touches only its own records.
- Permission is checked first (403), then ownership. Another actor's record and a missing one are both 404.
- **A result belongs to its owner alone.** An auditor and every kind of admin get 404 for another actor's
  result, whatever the policy says.

### 2.4 A tenant's routes come in two forms

| Form | Who | Example |
| --- | --- | --- |
| Names no tenant. The tenant is the credential's | `tenant_admin`, `auditor` | `GET /v1/clearinghouse/grant` |
| Names the tenant in the path | `clearinghouse_admin` | `GET /v1/clearinghouse/tenants/{tenant_id}/grant` |

Each refuses the other's credential with 403, and both say where to go instead (**recorded**). With
`LPB_HTTP_PRIVATE_PORT` set the second form, onboarding, the tenant list, top-ups and the wallet are served
only on the private address, and a clearinghouse admin key is refused everywhere on the public one. Our
deployments use one listener.

### 2.5 Route and credential

**Recorded** for every GET. `✓` is 200. Columns: none, `actor` (its own records), `auditor`, `tenant_admin`,
`clearinghouse_admin`.

| GET | none | actor | auditor | tenant admin | clearinghouse admin |
| --- | --- | --- | --- | --- | --- |
| `/livez`, `/readyz`, `/openapi.json`, `/docs`, `/v1/offerings` | ✓ | ✓ | ✓ | ✓ | ✓ |
| `/v1/runners?app=` | 401 | ✓ | ✓ | ✓ | ✓ |
| `/v1/jobs` | 401 | ✓ own | ✓ tenant | ✓ tenant | ✓ (its own tenant, `default`, so `[]`) |
| `/v1/jobs/{id}`, `/v1/jobs/{id}/cost` | 401 | ✓ own, else 404 | ✓ | ✓ | ✓ |
| `/v1/jobs/{id}/result` | 401 | own only | 404 | 404 | 404 |
| `/v1/costs/projections`, `/v1/costs/summary` | 401 | ✓ own | ✓ | ✓ | ✓ |
| `/v1/costs/reconciliation?tenant_id=&actor_id=` | 401 | 403 | ✓ | ✓ | ✓ |
| `/v1/allowance` | 401 | ✓ | 404 | 404 | 404 |
| `/v1/allowance?actor_id=` | 401 | ✓ own | ✓ | ✓ | 404 |
| `/v1/events` | 401 | 501 | 501 | 501 | 501 |
| `/v1/keys` | 401 | 403 | ✓ tenant | ✓ tenant | ✓ every tenant |
| `/v1/keys?tenant_id={other}` | 401 | 403 | 403 | 403 | ✓ |
| `/v1/clearinghouse/grant`, `/actors`, `/actors/{id}/allocation`, `/keys`, `/usage` | 401 | 403 | ✓ | ✓ | 403 |
| `/v1/clearinghouse/discovery` | 401 | 403 | ✓ | ✓ | ✓ |
| `/v1/clearinghouse/wallet`, `/tenants` | 401 | 403 | 403 | 403 | ✓ |
| `/v1/clearinghouse/tenants/{id}/grant`, `/actors`, `/keys`, `/usage` | 401 | 403 | 403 | 403 | ✓ |

Writes (those marked * are **recorded**, the rest are from the policy):

| Write | actor | auditor | tenant admin | clearinghouse admin |
| --- | --- | --- | --- | --- |
| `POST /v1/jobs` | ✓* | 403* | ✓ | ✓ |
| `POST /v1/jobs/{id}/cancel` | own*, another's 404* | 403* | ✓ tenant | ✓ |
| `POST /v1/jobs/{id}/usage` | own* | 403 | ✓ | ✓ |
| `POST /v1/keys` (`actor`, `auditor`) | 403 | 403 | ✓* own tenant, another's 403* | ✓ |
| `POST /v1/keys` (`tenant_admin`, `clearinghouse_admin`) | 403 | 403 | 403* | ✓* |
| `POST /v1/keys/{id}/rotate`, `/revoke` | 403 | 403 | ✓* not an admin key* | ✓ |
| `POST /v1/clearinghouse/keys` | 403 | 403 | ✓* auditor only | 403 |
| `POST /v1/clearinghouse/actors/{id}/allocation` and `/top-up`, `/status`, `/revoke`, `/rotate-payment-key` | 403 | 403 | ✓* | 403 |
| `POST /v1/clearinghouse/tenants` (onboard), `/{id}/status` | 403 | 403 | 403 | ✓* |
| `POST /v1/clearinghouse/tenants/{id}/grant/top-up` | 403 | 403 | 403* | ✓* |
| `POST /v1/costs/sync` | 403 | 403 | 403* | ✓* |
| `POST /v1/sessions` | 501* | 501 | 501 | 501 |

### 2.6 Telling what a token is

There is no `GET /v1/me` at the pin. It is planned (ISS-29, section 9). Until then, these calls change nothing
and together name the kind. All statuses are **recorded**:

| Call | actor | auditor | tenant admin | clearinghouse admin |
| --- | --- | --- | --- | --- |
| `GET /v1/clearinghouse/grant` | 403 | 200 | 200 | 403 |
| `GET /v1/clearinghouse/tenants` | 403 | 403 | 403 | 200 |
| `POST /v1/keys/key_none/revoke` | 403 (policy) | 403 (policy) | 400 `no active key` | 400 (policy) |

The first tells a tenant's keys from the others. The third would tell an auditor from a tenant admin, by asking
to revoke a key that cannot exist. Only its tenant admin answer is recorded. `GET /v1/clearinghouse/grant` also
gives the tenant's id, which `POST /v1/keys` requires.

---

## 3. Endpoint reference

56 operations over 49 paths, plus `/livez`, which the schema hides.

### 3.0 Conventions on the wire

- **JSON, UTF-8.** Times are ISO-8601 UTC with microseconds and `Z`.
- **Money and rates are decimal strings**, never numbers, some with an exponent or 36 decimal places. Request
  amounts may be a string or a number.
- **Ids.** Jobs are UUIDs, keys `key_…`. A tenant, grant, allocation and payment session id is Batteries' opaque
  string, such as `AaIp-3QXevacIP90mDv3xg`.
- **Responses carry every field.** The schema marks defaults as optional, but all are serialized.
- **Requests are strict.** An unknown field is 422, and so is a body that still names `grant_id`
  (**recorded**: `"Extra inputs are not permitted"`).
- **Ids and labels are at most 200 characters** with no NUL. A longer one in a path or query is 422 (**recorded**).
- **A `/v1/` body over 16 MiB** is 413 `request_too_large` before the credential is checked.
- **No CORS headers.** A browser cannot call the engine.

Errors are `{"error": string, …}`, except 422, which is FastAPI's `{"detail": [{type, loc, msg, input, ctx?}]}`.

| Status | Extra in the body | When |
| --- | --- | --- |
| 400 | `code: "cursor_mismatch"` on a usage cursor, else none | `InvalidRequest` |
| 401 | | No or bad credential |
| 402 | `job` when a job failed | No allocation, or the allowance is spent |
| 403 | `job` when the signer refused the payer | Policy, or `not_authorized` |
| 404 | `job` for `no_offering` | Missing, or another actor's |
| 409 | `code: "operation_exists"` or `"operation_in_progress"`, with `job` or `operation {command, operation_ref, state}`. `Retry-After` when in progress | A repeated `operation_ref` |
| 409 | `code: "operation_conflict"`, with `operation`. For a job only the `Livepeer-Job-Id` header names it (**recorded**) | A reference used for another request |
| 409 | `code: "already_allotted"`, `actor: ActorAllocation` (**recorded**) | Allotting twice |
| 409 | `code: "job_not_finished"`, `job`, `Retry-After: 1` (**recorded**) | The result of a job still queued or running |
| 409 | `code: "job_not_queued"`, `job` (**recorded**) | Cancelling a job that is not queued |
| 409 | `"provider HTTP 409: insufficient unallocated grant balance"`, no `code` (**recorded**) | Allotting or topping up past the grant |
| 410 | `code: "result_expired"`, `job` | A result no longer kept, or an immediate job's |
| 410 | `job`, **no `code`** (**recorded**) | The result of a cancelled job |
| 413 | `code`, `limit_bytes` | Body too large |
| 501 | `milestone`, `ticket` (**recorded**) | Reserved |
| 502, or 400, 404, 409, 422 passed through | `"provider HTTP <n>: …"` | Batteries answered an error |
| 503 | `Retry-After` for admission and a full queue | `ProviderUnavailable`, `NoCapacity` |
| a failed job's | `job`, `Livepeer-Job-Id` | Section 5.5 |

### 3.1 Health and catalog

**`GET /livez`** → `{"status":"ok"}`.

**`GET /readyz`** → `EngineHealth`, 200 when `ready`, else 503 with the same body. `ready` is true once discovery
has been tried at all, so read `discovery_fresh` and the two `*_error` fields too. Recorded:

```json
{"role":"both","ready":true,"discovery_fresh":true,"discovery_observed_at":"2026-11-30T01:03:42.423620Z",
 "discovery_error":null,"cost_sync_at":"2026-11-30T01:03:42.456877Z","cost_sync_error":null,
 "cost_sync_set_aside":0,"running_jobs":0,"queued_jobs":0,"oldest_queued_s":null,
 "version":"0.0.1.dev1+g4b900e4ea"}
```

Alert on `oldest_queued_s`, not on the depth of the queue.

**`GET /v1/offerings?app=`** → `Offering[]`, public. An unknown app is `[]`. No pagination. Recorded: 28 offerings,
19 `single-shot` and 9 `persistent`, all `available` and none stale, 15 priced per `fixed` request and 13 per
`seconds`, every rate stamped by the orchestrator. No app was listed twice that day, though an app advertised in
two units is two offerings.

```json
{"app":"blueclaw/audio/whisper-large-v3","modes":["single-shot"],
 "rate_low":{"amount":"5023924289","currency":"wei","unit":"seconds",
   "price_usd":"0.000008333333333333333333333333333333","source":"orchestrator",
   "observed_at":"2026-11-30T01:04:02.862100Z","observed_by":"orchestrator"},
 "rate_high":{"…":"the same"},
 "rate_status":"available","stale":false,"runner_count":1,"ready_count":1,
 "observed_at":"2026-11-30T01:04:27.492421Z"}
```

`rate_status` is `available` only for a rate the signer will pay: `wei` per `seconds` or `fixed`. `ready_count` can
be 0 for an app that can still run a job: advertised capacity is a hint, never a gate.

### 3.2 Runners

**`GET /v1/runners?app=`** → `Runner[]`. Needs `discover`. `app` is required. `price_info` is what the runner
advertises, kept as it came, and any part can be missing. `metadata` is the runner's own JSON in a string and its
shape differs between operators. The recorded one names its model as `model_name`, where others use
`model: {name, source}`.

```json
{"url":"https://orch.example/apps/runner_qxycszj6/app","app":"blueclaw/audio/whisper-large-v3",
 "mode":"single-shot","orchestrator_url":"https://orch.example",
 "capacity":4,"capacity_used":0,"capacity_available":4,
 "price_info":{"price":"5023924289","price_usd":"0.000008333333333333333333333333333333",
   "currency":"wei","unit":"seconds"},
 "observed_at":"2026-11-30T01:04:02.862100Z","version":"1.0.3",
 "metadata":"{\"admission\":\"candidate\",\"endpoints\":{\"transcriptions\":{\"path\":\"/v1/audio/transcriptions\",…"}
```

`metadata` is cut short and `gpu` left out. Section 4 has the whole shape.

### 3.3 Jobs

**`POST /v1/jobs`**, body `JobRequest`. With `mode: "immediate"` the response **is the runner's answer**: its
status, content type and bytes, plus `Livepeer-Job-Id`. `?stream=true` or `Accept: text/event-stream` streams it.
With `mode: "async"` it is the `Job`. Section 5 has both. Recorded refusals: a path not starting with `/` is 400,
a path with `.` or `..` segments is 422, an unknown field is 422, a stream of an async job is 400.

**`GET /v1/jobs?limit=&before=`** → `Job[]`, newest first. `limit` 1 to 500, default 50. `before` is the last job's
`created_at` with an offset. One without an offset is 422 (**recorded**). No filter by state, app or actor, no total.

**`GET /v1/jobs/{id}`** → `Job`, with `Retry-After: 1` while it is queued or running (**recorded**).

**`GET /v1/jobs/{id}/result`** → the stored bytes of a succeeded async job, with the runner's content type. Owner
only.

**`POST /v1/jobs/{id}/cancel`** → `Job`. No body.

**`POST /v1/jobs/{id}/usage`**, body `{"quantities": {"<unit>": <int>}}` → `Job`. Once, for a succeeded job. Anything
else is 400 (**recorded**: `"usage can only be reported for a succeeded job"`). The same report again answers with
the stored one. Different quantities are 400.

**`GET /v1/jobs/{id}/cost`** → `JobCost`. A queued job's is `pending` with zero fees, a cancelled one's is `none`
(both **recorded**).

A recorded async job, just submitted:

```json
{"id":"e5d2d117-…","actor_id":"alice","tenant_id":"AaIp-3QXevacIP90mDv3xg","operation_ref":"as-1",
 "mode":"async","app":"nobody/runs-this","capability":null,"model":null,"state":"queued","attempts":[],
 "failure":null,"result":null,"usage":null,"created_at":"2026-11-30T01:04:35.109896Z",
 "completed_at":null,"started_at":null}
```

### 3.4 Costs and allowance

**`GET /v1/costs/projections?limit=`** → `JobCost[]`, at most 25.

**`GET /v1/costs/summary?start=&end=&actor_id=`** → `CostSummary`. Without `start`, the 30 days before `end`. `by_class`
always has all four classes. `by_app[app]` has only the classes its attempts have.

**`GET /v1/costs/reconciliation?tenant_id=&actor_id=&allocation_id=`** → `Reconciliation`. `tenant_id` is required, and
its absence is 422 for every kind (**recorded**). Without `actor_id` it is 404 unless `allocation_id` names an
allocation that paid an attempt. There is no figure for a whole tenant.

**`POST /v1/costs/sync`** → `SyncReport`. A clearinghouse admin's.

**`GET /v1/allowance?actor_id=`** → `Allowance`. An actor reads its own without `actor_id`. A revoked allocation still
answers, with `status: "revoked"` (**recorded**).

### 3.5 Keys

| Route | Body | Answer |
| --- | --- | --- |
| `POST /v1/keys` | `IssueKeyBody`, `tenant_id` required | 201 `IssuedKey` |
| `GET /v1/keys?tenant_id=` | | `AccessKey[]`, no pagination |
| `GET /v1/keys/{key_id}` | | `AccessKey` |
| `POST /v1/keys/{key_id}/rotate` | `RotateKeyBody` | 201 `IssuedKey` with a new key id |
| `POST /v1/keys/{key_id}/revoke` | none | **204, no body** |
| `GET`, `POST /v1/clearinghouse/keys`, `GET …/{key_id}`, `POST …/{key_id}/rotate`, `/revoke` | `TenantKeyBody`: `auditor` or `tenant_admin` | The same, for the credential's tenant |
| The same under `/v1/clearinghouse/tenants/{tenant_id}/keys` | | For a clearinghouse admin |

A replay answers 201 with `Idempotent-Replayed: true`, `token: null` and `replayed: true` (**recorded**). Revoking a
key that is not active is 400 (**recorded**). The bootstrap admin key is kept under the tenant `default`, where a
clearinghouse admin lists it at `/v1/clearinghouse/tenants/default/keys` (**recorded**) and may rotate it.

### 3.6 A tenant's people and allocations

| Route | Body | Answer |
| --- | --- | --- |
| `GET /v1/clearinghouse/actors?status=&allotted=&limit=` | | `KnownActor[]`, `limit` 1 to 1000, default 500, no cursor |
| `GET /v1/clearinghouse/actors/{actor_id}/allocation` | | `AllocationRead`: the record, and `allowance` as the provider reports it (`null` when it could not be read). 404 with no allocation |
| `POST …/allocation` | `AllotBody` | 201 `ActorAllocation` |
| `POST …/allocation/top-up` | `TopUpRequest` | 200 `ActorAllocation` |
| `POST …/allocation/status` | `{"status": "active" \| "paused"}` | 200 `ActorAllocation`. `exhausted` and `revoked` pass the schema and are 400 (**recorded**) |
| `POST …/allocation/revoke` | none | 200 `ActorAllocation`. What was not spent returns to the grant |
| `POST …/allocation/rotate-payment-key` | `RotateBody` | 200 `ActorAllocation` |

Recorded on a throwaway tenant: allotting, a second allotment refused, a top-up, pause and resume, a key rotation, a
revoke that put the money back in the grant, and a new allotment for the same person afterwards. An allotment of
`0` is accepted. A currency other than the grant's is 400 `amount must be in USD`.

`KnownActor.allotted` **stays true after a revoke** (**recorded**). Read `allocation.status`.

```json
{"tenant_id":"AaIp-3QXevacIP90mDv3xg","actor_id":"alice","label":"Alice","name":null,
 "allocation":{"tenant_id":"AaIp-3QXevacIP90mDv3xg","actor_id":"alice","grant_id":"AaIp-3QXevacIP90mDv3xg",
   "allocation_id":"AaIp-3SNcuWOJz3oYZZ4pA","api_key_id":"AaIp-3Tzd6q2VukI2y9xgQ",
   "secret_ref":{"ref":"db:…"},"currency":"USD","status":"active",
   "created_at":"2026-11-30T01:04:34.971480Z","updated_at":"2026-11-30T01:04:35.069638Z",
   "label":"Alice","credential_custody":"secret_store"},
 "first_seen_at":null,"last_seen_at":null,"allotted":true}
```

### 3.7 The grant, the tenants and the wallet

| Route | Who | Answer |
| --- | --- | --- |
| `GET /v1/clearinghouse/grant` | tenant admin, auditor | `TenantGrant` |
| `POST /v1/clearinghouse/tenants` | clearinghouse admin | 201 `OnboardedTenant` with the first tenant admin key, shown once |
| `GET /v1/clearinghouse/tenants` | clearinghouse admin | `TenantGrant[]` |
| `POST /v1/clearinghouse/tenants/{id}/grant/top-up` | clearinghouse admin | **204, no body** |
| `POST /v1/clearinghouse/tenants/{id}/status` | clearinghouse admin | `TenantState`. Pausing stops every payment of the tenant |
| `GET /v1/clearinghouse/wallet` | clearinghouse admin | `WalletReport` |

```json
{"tenant_id":"AaIp-3QXevacIP90mDv3xg","name":"Research 3","status":"active",
 "total":{"amount":"26","currency":"USD"},"unallocated":{"amount":"23.5","currency":"USD"},
 "spent":{"amount":"0","currency":"USD"},"allocated_unspent":{"amount":"2.5","currency":"USD"}}
```

`unallocated` and `allocated_unspent` together are what the tenant may still spend. What is allocated in all is
`spent + allocated_unspent`, which is what our provider client shows. `unallocated` is a figure to read, not one
the engine refuses by: Batteries refuses.

The wallet report with no signer, recorded: `{"escrow":[],"unspent_grants":[{"unspent":{"amount":"56.0","currency":"USD"},"grants":3}],"signer":{"ready":false,"reason":"not_configured"}}`.

### 3.8 Usage, the runner list and what is reserved

**`GET /v1/clearinghouse/usage?cursor=&limit=`** → `UsagePage`, the tenant's payment records oldest first. Not in the
checked-in schema (0.2).

**`GET /v1/clearinghouse/discovery`** → livepeer/node's own document, byte for byte. It is the runner list a `work`
engine reads.

**`GET /v1/events`** → 501 `{"milestone":"held","ticket":"ISS-18"}`. **`POST /v1/sessions`** → 501
`{"milestone":"M4","ticket":"ISS-27"}` (both **recorded**).

---

## 4. Schemas

Generated from the `/openapi.json` the recorded engine served. Response fields are shown as required because every
one is serialized. On request bodies `?` marks what may be left out. Money, rates and fees are decimal strings,
and `JobRequest.raw_body` is URL-safe base64.

```ts
interface AccessKey {
  key_id: string;
  kind: "actor" | "clearinghouse_admin" | "tenant_admin" | "auditor" | "service";
  actor_id: string;
  tenant_id: string;
  permissions: string[];
  label: string;
  created_at: string;
  revoked_at: string | null;
}

interface ActorAllocation {
  tenant_id: string;
  actor_id: string;
  grant_id: string;
  allocation_id: string;
  api_key_id: string;
  secret_ref: SecretRef;
  currency: "USD" | "ETH";
  status: "active" | "paused" | "exhausted" | "revoked";
  created_at: string;
  updated_at: string;
  label: string;
  credential_custody: "secret_store" | "work_engine";
}

interface AllocationRead {
  tenant_id: string;
  actor_id: string;
  grant_id: string;
  allocation_id: string;
  api_key_id: string;
  secret_ref: SecretRef;
  currency: "USD" | "ETH";
  status: "active" | "paused" | "exhausted" | "revoked";
  created_at: string;
  updated_at: string;
  label: string;
  credential_custody: "secret_store" | "work_engine";
  allowance: Allowance | null;
}

interface AllotBody {
  amount: MoneyInput;
  label?: string; // default "" max length 200
  operation_ref: string; // max length 200, min length 1
}

interface Allowance {
  allocation_id: string;
  status: string;
  granted: Money | null;
  spent: Money | null;
  available: Money | null;
}

interface Attempt {
  job_id: string;
  number: number;
  runner_url: string | null;
  orchestrator_url: string | null;
  allocation_id: string | null;
  sessions: SignedSession[];
  payment_sent: boolean;
  outcome: "in_flight" | "succeeded" | "refused" | "unreachable" | "payment_refused" | "payment" | "timeout" | "http" | "abandoned" | "payment_unknown";
  status_code: number | null;
  started_at: string;
  ended_at: string | null;
  timings: CallTimings | null;
}

interface AttemptCost {
  attempt_number: number;
  cost_class: "delivered" | "failed_after_payment" | "uncertain" | "pending";
  fees: Fees;
}

interface CallTimings {
  challenge_ms: number | null;
  signing_ms: number | null;
  response_ms: number | null;
}

interface CostSummary {
  start: string;
  end: string;
  by_class: Record<"delivered" | "failed_after_payment" | "uncertain" | "pending", Fees>;
  jobs_with_cost: number;
  jobs_pending: number;
  by_app: Record<string, Record<"delivered" | "failed_after_payment" | "uncertain" | "pending", Fees>>;
}

interface EngineEvent {
  sequence: number;
  id: string;
  type: "job.created" | "job.finished" | "usage.reported" | "cost.observed" | "cost.corrected";
  schema_version: number;
  occurred_at: string;
  tenant_id: string;
  actor_id: string;
  job_id: string;
  operation_ref: string | null;
  payload: Record<string, unknown>;
}

interface EngineHealth {
  role: "both" | "work" | "clearinghouse";
  ready: boolean;
  discovery_fresh: boolean;
  discovery_observed_at: string | null;
  discovery_error: "unavailable" | "invalid_answer" | null;
  cost_sync_at: string | null;
  cost_sync_error: "unavailable" | "invalid_answer" | "store_error" | null;
  cost_sync_set_aside: number | null;
  running_jobs: number;
  queued_jobs: number;
  oldest_queued_s: number | null;
  version: string;
}

interface EscrowAccount {
  chain_id: string;
  contract_address: string;
  sender: string;
  deposit: Money;
  reserve: Money;
  confirmed_through_block: number;
}

interface EventPage {
  events: EngineEvent[];
  next_cursor: number;
}

interface Failure {
  kind: "no_offering" | "no_capacity" | "not_provisioned" | "refused" | "unreachable" | "payment" | "payment_unknown" | "timeout" | "runner_rejected" | "runner_error" | "interrupted" | "abandoned" | "result_not_stored";
  message: string;
  status_code: number | null;
  body: string | null;
  payment_sent: boolean;
  reason: "not_authorized" | "allowance_exhausted" | "signer_unavailable" | "signer_unknown" | "cancelled" | null;
}

interface Fees {
  fee_eth: string;
  fee_usd: string | null;
  row_count: number;
}

interface IssueKeyBody {
  kind?: "actor" | "clearinghouse_admin" | "tenant_admin" | "auditor" | "service"; // default "actor"
  actor_id: string; // max length 200, min length 1
  tenant_id: string; // max length 200, min length 1
  permissions?: string[] | null;
  label?: string; // default "" max length 200
  operation_ref: string; // max length 200, min length 1
}

interface IssuedKey {
  key: AccessKey;
  token: string | null;
  replayed: boolean;
}

interface Job {
  id: string;
  actor_id: string;
  tenant_id: string;
  operation_ref: string | null;
  mode: "immediate" | "async";
  app: string;
  capability: string | null;
  model: string | null;
  state: "queued" | "running" | "succeeded" | "failed" | "uncertain";
  attempts: Attempt[];
  failure: Failure | null;
  result: ResultRef | null;
  usage: MeasuredUsage | null;
  created_at: string;
  completed_at: string | null;
  started_at: string | null;
}

interface JobCost {
  job_id: string;
  status: "none" | "pending" | "observed" | "corrected";
  fees: Fees;
  attempts: AttemptCost[];
  first_observed_at: string | null;
  updated_at: string | null;
  billable: Fees;
}

interface JobRequest {
  app: string; // max length 200, min length 1
  path?: string; // default ""
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE"; // default "POST"
  payload?: Record<string, unknown> | null;
  raw_body?: string | null; // max length 11184812
  content_type?: string | null;
  headers?: [string, string][];
  return_http_errors?: boolean; // default false
  operation_ref?: string | null;
  capability?: string | null;
  model?: string | null;
  mode?: "immediate" | "async"; // default "immediate"
  max_attempts?: number; // default 3 min 1, max 10
  timeout_s?: number; // default 300, above 0, max 3600
  first_byte_timeout_s?: number; // default 60, above 0, max 3600
  idle_timeout_s?: number | null; // default 60
}

interface KnownActor {
  tenant_id: string;
  actor_id: string;
  label: string;
  name: string | null;
  allocation: ActorAllocation | null;
  first_seen_at: string | null;
  last_seen_at: string | null;
  allotted: boolean;
}

interface MeasuredUsage {
  quantities: Record<string, number>;
  source: "app_reported" | "engine_meter";
  reported_at: string;
}

interface MoneyInput {
  amount: number | string;
  currency: "USD" | "ETH";
}

interface Money {
  amount: string;
  currency: "USD" | "ETH";
}

interface ObservedRate {
  amount: string;
  currency: string;
  unit: string;
  price_usd: string | null;
  source: "orchestrator";
  observed_at: string;
  observed_by: "orchestrator" | "engine";
}

interface Offering {
  app: string;
  modes: string[];
  rate_low: ObservedRate | null;
  rate_high: ObservedRate | null;
  rate_status: "available" | "missing";
  stale: boolean;
  runner_count: number;
  ready_count: number;
  observed_at: string;
}

interface OnboardBody {
  name: string; // max length 200, min length 1
  amount: MoneyInput;
  admin_actor_id?: string; // default "tenant-admin" max length 200, min length 1
  operation_ref: string; // max length 200, min length 1
}

interface OnboardedTenant {
  tenant_id: string;
  name: string;
  admin_key: IssuedKey | null;
}

interface PriceInfo {
  price: string | null;
  price_usd: string | null;
  currency: string | null;
  unit: string | null;
}

interface Reconciliation {
  tenant_id: string;
  actor_id: string | null;
  allocation_id: string;
  other_allocations: string[];
  provider_spent: Money | null;
  by_class: Record<"delivered" | "failed_after_payment" | "uncertain" | "pending", Fees>;
  unattributed: Fees;
  balanced: boolean | null;
}

interface ResultRef {
  storage: "inline" | "stored";
  content_type: string;
  size_bytes: number;
  sha256: string;
  location: string | null;
  expires_at: string | null;
}

interface RotateBody {
  operation_ref: string; // max length 200, min length 1
}

interface RotateKeyBody {
  label?: string | null;
  operation_ref: string; // max length 200, min length 1
}

interface Runner {
  url: string;
  app: string;
  mode: string | null;
  orchestrator_url: string | null;
  capacity: number | null;
  capacity_used: number | null;
  capacity_available: number | null;
  price_info: PriceInfo | null;
  observed_at: string | null;
  version: string | null;
  metadata: string | null;
  gpu: RunnerGPU | null;
}

interface RunnerGPU {
  id: string | null;
  name: string | null;
  vram_mb: number | null;
}

interface SecretRef {
  ref: string;
}

interface Session {
  id: string;
  job_id: string;
  tenant_id: string;
  actor_id: string;
  app: string;
  state: "opening" | "open" | "closed" | "failed";
  proxy_path: string;
  opened_at: string | null;
  closed_at: string | null;
}

interface SessionRequest {
  app: string;
  operation_ref?: string | null;
  max_duration_s?: number; // default 3600 above 0
  idle_timeout_s?: number; // default 300 above 0
}

interface SetAsideUsage {
  id: string;
  reason: "missing_id" | "unknown_status" | "unreadable_created_at" | "unreadable_fee" | "unreadable_row" | "unstorable_id" | "unstorable_event_id" | "unstorable_manifest_id" | "unstorable_allocation_id" | "unstorable_payment_session_id" | "unstorable_request_id" | "unstorable_pipeline" | "unstorable_computed_fee_eth" | "unstorable_computed_fee_usd" | "unstorable_currency";
  computed_fee_eth: string | null;
  computed_fee_usd: string | null;
  raw: string;
}

interface SignedSession {
  manifest_id: string;
  payment_session_id: string | null;
  match: "unmatched" | "matched" | "ambiguous";
  payment_state: "unknown" | "paid" | "unpaid";
}

interface SignerReadiness {
  ready: boolean;
  reason: "not_configured" | "unavailable" | "no_identity" | null;
}

interface StatusBody {
  status: "active" | "paused" | "exhausted" | "revoked";
}

interface SyncReport {
  pages: number;
  rows_seen: number;
  rows_new: number;
  jobs_updated: number;
  rows_set_aside: number;
}

interface TenantGrant {
  tenant_id: string;
  name: string;
  status: string;
  total: Money;
  unallocated: Money;
  spent: Money;
  allocated_unspent: Money;
}

interface TenantKeyBody {
  kind?: "auditor" | "tenant_admin"; // default "auditor"
  actor_id: string; // max length 200, min length 1
  label?: string; // default "" max length 200
  operation_ref: string; // max length 200, min length 1
}

interface TenantState {
  tenant_id: string;
  status: "active" | "paused";
}

interface TenantStatusBody {
  status: "active" | "paused";
  operation_ref: string; // max length 200, min length 1
}

interface TopUpRequest {
  amount: MoneyInput;
  operation_ref: string; // max length 200, min length 1
}

interface UnspentGrants {
  unspent: Money;
  grants: number;
}

interface UsageBody {
  quantities: Record<string, number>;
}

interface UsagePage {
  items: UsageRow[];
  next_cursor: string;
  set_aside: SetAsideUsage[];
}

interface UsageRow {
  id: string;
  event_id: string | null;
  status: "applied" | "quarantined" | "ignored" | "duplicate";
  manifest_id: string | null;
  allocation_id: string | null;
  payment_session_id: string | null;
  request_id: string | null;
  pipeline: string | null;
  computed_fee_eth: string | null;
  computed_fee_usd: string | null;
  currency: string | null;
  created_at: string;
}

interface WalletReport {
  escrow: EscrowAccount[];
  unspent_grants: UnspentGrants[];
  signer: SignerReadiness;
}
```

---

## 5. Jobs

Sources: `docs/contracts/engine.md`, `services/jobs.py`, `services/async_jobs.py`, `services/failover.py`,
`http/app.py`.

### 5.1 An immediate job

`POST /v1/jobs` holds the request open while the engine dispatches. In order: permission, the reference rules,
an admission slot, the job row, candidates for the app, the actor's payment key, then runners in turn up to
`max_attempts`. The engine answers a runner's 402 by asking the signer and stores the manifest before it signs.

The body is **returned once and not kept**. The job records a `ResultRef` with `storage: "inline"`, a size and a
`sha256`. `GET …/result` on it is 410. The request body is not kept either, only a fingerprint.

Runners come first: an unknown app is 404 `no_offering` even for an actor with no allocation. A queued async job
is asked the other way round, its actor first.

### 5.2 Modes

| Mode | How | Status |
| --- | --- | --- |
| Single-shot, buffered | `mode: "immediate"` | Built |
| Single-shot, streamed | `mode: "immediate"` with `?stream=true` or `Accept: text/event-stream` | Built |
| Queued | `mode: "async"` | **Built** |
| Persistent session | `POST /v1/sessions` | 501, ISS-27 |
| Continuous media | none | Stretch scope |

The engine does not filter runners by `mode` (`services/discovery.py`). The first version of this document, from
the engine's own ISS-27 guide of the time, recorded that a plain job sent to a `persistent` app reserves a paid
session. D70 makes opening one from a job the plan. Not tested here. Do not offer persistent apps as jobs. Recorded persistent apps: `live-transcode`, `live/flux-klein`,
`live/sd-turbo`, `live/video-to-video`, `live/voice-agent`, `livepeer-example/swarm-publish-demo`,
`media/ffmpeg-live`, `nookcall/conference-m`, `nookcall/conference-s`.

### 5.3 Async jobs

**Submit.** `POST /v1/jobs` with `"mode": "async"`.

| Submit | Answer |
| --- | --- |
| Accepted | **202**, the `Job` `queued`, `Location` and `Livepeer-Job-Id` (**recorded**) |
| The same request under a reference already used | **200**, that job in whatever state, `Idempotent-Replayed: true` (**recorded**) |
| Another request under that reference, or an immediate one | 409 `operation_conflict` (**recorded**) |
| The actor has no allocation | 402, the job recorded `failed`, `not_provisioned` (**recorded**) |
| `?stream=true`, or `return_http_errors` | 400 (**recorded** for the stream) |
| `LPB_ASYNC_MAX_QUEUED` (1000) already waiting | 503 + `Retry-After`, nothing stored |

Submit checks permission, the path, the reference and the allocation. It does not look at runners, so **a misspelt
app is accepted and waits** until the queue's time limit. Validate the app against `/v1/offerings` first. The job
belongs to the actor, so a key revoked while it waits does not stop it. Spending does stop: the allocation is read
again at dispatch.

**Running.** A worker in the engine's process claims the oldest job it can run. At most `LPB_ASYNC_WORKERS` (4) run
at once, inside the admission limits that immediate jobs share. A job waits, unpaid, while no runner is listed for
its app, while every runner it would pay is full, or while its credential cannot be read. After
`LPB_ASYNC_QUEUE_TTL_S` (1 hour) it ends `failed`, `no_capacity`, with nothing paid. `timeout_s` (at most 3600)
counts from the claim, which `started_at` records. `started_at` is `null` while queued **and for every immediate
job** (**recorded**).

**Result.**

| The job | `GET /v1/jobs/{id}/result` |
| --- | --- |
| `succeeded` | 200, the bytes, the runner's content type |
| `queued`, `running` | 409 `job_not_finished`, `Retry-After: 1` (**recorded**) |
| `failed`, `uncertain` | The failure's own status, with the job (**recorded**: 402 for `not_provisioned`) |
| cancelled | 410 with the job and no `code` (**recorded**) |
| past `expires_at` | 410 `result_expired` |
| immediate | 410 `result_expired` |

A stored result is kept `LPB_RETENTION_RESULTS_DAYS` (7) after the job ended and is at most
`LPB_ASYNC_RESULT_MAX_BYTES` (16 MiB). A larger answer ends the job `failed`, `result_not_stored`, **and it was
paid for**. Results are not encrypted by the engine. Many media runners answer with a URL to a file the provider
hosts, which expires on the provider's schedule: the engine stores the JSON, not the file.

**Cancel.** Only a `queued` job. It ends `failed` with kind `abandoned` and reason `cancelled`, unpaid. Cancelling it
again answers 200 with the job and writes nothing. A job that has been claimed or has ended is 409
`job_not_queued` (**recorded** for a cancel, a second cancel and a job that had ended). **A running job cannot
be cancelled.**

**Learning that it ended.** Polling `GET /v1/jobs/{id}` is the only way. No webhook, no long poll, no progress. A job
has no percentage.

**Restart.** A queued job stays queued. A claimed job with no attempt goes back, at most three counted claims. One
with an attempt ends `uncertain` or `failed` and is never run again. One engine process per database.

### 5.4 States and attempts

```text
                 ┌─► failed      cancelled, or past the queue's time limit
queued ──claim──► running ─► succeeded   a runner answered 2xx (and, async, its answer is stored)
                          ├─► failed     a known outcome
                          └─► uncertain  payment went out, or may have, and the outcome is unknown
```

`uncertain` is never retried by the engine and is kept by retention. Attempt outcomes: `in_flight`, `succeeded`,
`refused`, `unreachable`, `payment_refused`, `payment`, `timeout`, `http`, `abandoned`, `payment_unknown`.

Failover: an unpaid refusal tries another runner. A paid 503, 404 or 409 tries **another orchestrator**, at most
`LPB_MAX_PAID_ATTEMPTS` (2) times. A paid timeout, 502 or 504 is `uncertain`. A paid 500 or other 4xx is `failed`. On
a paid job, runners the signer can pay come first.

### 5.5 Failures

Branch on `failure.kind` and `reason`, not the status: 402 is `not_provisioned` or `allowance_exhausted`, and a 403
with no `job` is the policy while a 403 with one is `not_authorized`.

| `kind` | `reason` | Status | Paid? | What it means |
| --- | --- | --- | --- | --- |
| `no_offering` | | 404 | no | No runner serves the app. The same reference may run again |
| `no_capacity` | | 503 + `Retry-After` | no | Every runner it would pay is full, or an async job waited past the queue's limit |
| `not_provisioned` | | 402 | no | No allocation |
| `refused`, `unreachable` | | 503 + `Retry-After` | no | Every runner refused or could not be reached |
| `payment` | `not_authorized` | 403 | no | The key, the allocation or the grant is inactive. **A paused allocation reads as this** |
| `payment` | `allowance_exhausted` | 402 | no | The allocation is spent |
| `payment` | `signer_unavailable`, or none | 503 + `Retry-After: 10` | no | The signer could not be reached, or every runner was refused payment |
| `payment_unknown` | `signer_unknown` | 503 | maybe | The job is `uncertain`. Do not retry blindly |
| `timeout` | | 504 | maybe | |
| `runner_rejected` | | the runner's 4xx | yes | `failure.body` has its words, at most 4096 characters |
| `runner_error` | | 502 | yes | |
| `interrupted` | | 502 | maybe | The engine stopped |
| `abandoned` | none | n/a | maybe | The caller left a stream |
| `abandoned` | `cancelled` | 410 from the result | no | An async job cancelled while queued |
| `result_not_stored` | | 502 | **yes** | The answer was over the limit and is gone |

### 5.6 References

A repeat is `(tenant_id, actor_id, operation_ref)`. The fingerprint covers the app, path, method, payload or raw body,
labels, content type, headers, `return_http_errors`, and the mode when it is `async`. Timeouts may differ.

| The reference names a job that… | Immediate | Async |
| --- | --- | --- |
| does not exist | Runs | Queues |
| has another fingerprint | 409 `operation_conflict` | 409 `operation_conflict` |
| is queued or running | 409 `operation_in_progress` | 200, that job |
| succeeded, or is `uncertain` | 409 `operation_exists` | 200, that job |
| failed and never reached a runner | Runs a new job | Queues a new job |
| failed any other way | 409 `operation_exists` | 200, that job |

So a reference on an async submit is safe to retry after a lost answer, which an immediate job's is not. A
reference lives as long as its job.

### 5.7 Streaming

The headers wait for the runner's first chunk, so a failure before it is an ordinary error. After it, bytes are
relayed untouched and a failure **aborts the connection**. Read the job for the outcome. `first_byte_timeout_s` and
`idle_timeout_s` default to 60 s. A disconnect gives the runner `LPB_STREAM_SETTLE_S` (1 s) to finish. The runner's
`Content-Type` goes out byte for byte, parameters included, so compare the media type before the first `;`.

### 5.8 Inputs

A JSON object `payload`, or a `raw_body` of up to 8 MiB with a `content_type`. A URL inside a payload is passed to the
runner unchanged and **the runner fetches it**. The engine neither fetches nor hosts media. An async job's request is
kept until the job ends.

---

## 6. Money

Source: `docs/contracts/payments.md`.

### 6.1 The path

The engine presents the actor's payment key to the signer. The signer asks Batteries, which checks the balance. The
signer signs and emits one event per signing. Batteries debits the allocation. `per_actor` is the only allocation
mode: **an actor with no allocation fails before payment**, and nothing allots by itself.

| Called "funding" | What it is | Who |
| --- | --- | --- |
| Allowance change | Allot, top up an allocation, top up the grant, onboard. Bookkeeping at Batteries | The engine, on an admin's command, repeat-safe |
| Signer funding | The on-chain deposit and reserve | The wallet's owner, outside the engine |
| Spending guarantee | Does not exist. The allowance can overshoot | nobody |

A grant has no tie to what the wallet holds. The wallet report puts the two side by side and refuses nothing.

### 6.2 Commands that are safe to repeat

Every command that moves money or makes a credential takes an `operation_ref` of 1 to 200 characters, recorded before
the first provider call. Pausing and revoking take none, except pausing a tenant. A repeat answers the recorded
result with `Idempotent-Replayed: true`. One still running is 409 `operation_in_progress`, and after
`LPB_OPERATION_STALE_S` (120 s) a repeat resumes it. A refusal before anything applied frees the reference. A timeout
does not, so **repeat with the same reference, never a new one**.

A top-up of ours carries one reference for as long as it is tried (section 9 item 13).

### 6.3 Cost

Sync reads Batteries' usage feed every `LPB_COST_SYNC_INTERVAL_S` (30 s) and matches rows to attempts by
`(allocation_id, manifest_id)`.

| Class | Rule |
| --- | --- |
| `delivered` | The attempt succeeded and its answer reached the owner. For an async job the job must also have ended `succeeded` |
| `failed_after_payment` | Paid, and failed, or failed over from, or an async answer that could not be stored |
| `uncertain` | The attempt that left the job `uncertain` |
| `pending` | Still running, or no row yet. **Never zero** |

`JobCost.status` is `none`, `pending`, `observed` or `corrected`. `fees` is what the job cost the allocation.
`billable` is the delivered part. Both are final at `observed` or `corrected`. A row the engine cannot read is set
aside and counted in `cost_sync_set_aside`. A job priced per `seconds` has a total only afterwards. The cost reported is the expected value at signing, never on-chain settlement.

### 6.4 Units

| Field | Unit |
| --- | --- |
| `ObservedRate.amount`, `PriceInfo.price` | wei per `unit`. Can exceed 2^53 |
| `price_usd` | USD per the same unit, the advertiser's figure. Can be `null` |
| `Fees.fee_eth` | ETH, always present |
| `Fees.fee_usd` | USD, `null` when a row has no USD price, `"0"` with no rows |
| `Money` | `USD` or `ETH`, decimal string. Grants are USD by default |

Parse with a decimal type and accept exponents. Trailing zeros vary: recorded amounts include `"25"` and `"56.0"`.

---

## 7. Extension points

The interfaces are `typing.Protocol` classes in `src/livepeer_builder/protocols/__init__.py`. This repository changes
none of them. They matter for what could be built on the engine side.

| Protocol | What it supplies | Default |
| --- | --- | --- |
| `Authenticator`, `AccessPolicy`, `SecretStore` | Identity | API keys and JWT, `DefaultPolicy`, an encrypted table |
| `DiscoverySource`, `SelectionPolicy` | Runners and their order | `HttpDiscoverySource`, `MostCapacityFirst` |
| `RunnerTransport`, `StreamingRunnerTransport`, `BoundedRunnerTransport` | The paid call | `SdkRunnerTransport` |
| `CredentialResolver`, `AllocationManager`, `UsageSource`, `AllowanceReader` | Payments | Batteries in the `both` role, the remote adapters in the `work` role |
| `EventFeed`, `SessionManager` | Reserved | 501 |

A payment provider such as PymtHouse would implement the four payment protocols (section 9 item 5).

---

## 8. Running it

### 8.1 Ours

| | Engine | How |
| --- | --- | --- |
| Railway | `livepeer-engine`, published by this repository's CI from `aquareum/engine` at the pin | `.railway/railway.ts`, `docs/railway.md` |
| Compose | Built from the same pin | `deploy/compose.yaml`, `network` profile |
| Setting an instance up | | `./livepeer connect-engine`, or the same calls by hand on Railway |

The engine publishes no images, packages or releases of its own. Its Dockerfile is `deploy/dev-stack/engine/Dockerfile`:
Python 3.12 slim, uid 10001, SQLite in `/data`, port 8080.

### 8.2 Settings that change what a client sees

Environment variables, prefix `LPB_`. Full table in `docs/RELIABILITY.md`.

| Variable | Default | Effect |
| --- | --- | --- |
| `LPB_ROLE` | `both` | 1.3 |
| `LPB_DATABASE_URL` | SQLite | or `postgresql+asyncpg://…` |
| `LPB_DISCOVERY_URL` | required | livepeer/node's `/discovery`, read every 15 s |
| `LPB_SIGNER_URL` | unset | Without it the engine starts and **runs jobs unpaid** |
| `LPB_BATTERIES_URL`, `LPB_BATTERIES_TOKEN` | unset | Allotment, allowance, cost sync |
| `LPB_BATTERIES_GRANTS_TOKEN` | unset | The tenant desk. Without it onboarding and the tenant list are absent |
| `LPB_SECRET_KEY` | unset | Required with Batteries |
| `LPB_MAX_CONCURRENT_JOBS`, `…_PER_APP` | 64, unset | Admission |
| `LPB_ASYNC_WORKERS`, `_MAX_QUEUED`, `_QUEUE_TTL_S`, `_RESULT_MAX_BYTES` | 4, 1000, 3600, 16 MiB | 5.3 |
| `LPB_RETENTION_RESULTS_DAYS` | 7 | How long an async result is kept |
| `LPB_RETENTION_JOBS_DAYS`, `_USAGE_DAYS` | unset | Keep forever. `uncertain` jobs are always kept |
| `LPB_MAX_PAID_ATTEMPTS` | 2 | Paid failover |
| `LPB_HTTP_PRIVATE_PORT`, `_HOST` | unset, `127.0.0.1` | The private listener |
| `LPB_HTTP_MAX_REQUEST_BYTES` | 16 MiB | 413 |
| `LPB_AUTH`, `LPB_JWT_*` | `api_keys` | Identity provider tokens |
| `LPB_ALLOCATION_MODE`, `LPB_SHARED_*` | | Gone, and ignored if set |

### 8.3 Commands

`lpb migrate`, `revision`, `backup`, `restore`, `verify`, `purge`, `bootstrap-admin`, `gen-secret-key`, `smoke`, `serve`,
`payments check` (read-only), `gen-docs`. `bootstrap-admin` issues the first admin key once and then refuses with
`an admin key already exists`.

---

## 9. Gaps and surprises for a front end

**Getting in**

1. **No "who am I" route.** 2.6 has a workaround.
2. **No CORS.** A server has to sit in front, which is where tokens stay anyway.
3. **A lost last clearinghouse admin key cannot be reissued.** While one works it can issue a spare at `POST /v1/keys`
   in the `both` role, and rotate itself. Keep two.
4. **In the `work` role the app would not work as it is.** The routes it uses for people, allocations and the grant are
   the clearinghouse's, which a `work` engine does not serve. The app could read the grant and the people at the
   clearinghouse's own address. It could not give anyone a budget there: the clearinghouse hands the allocation's payment
   key to whoever asked, once, and the engine then has no record of the person and can't pay for their jobs. Only
   `engine.payments.allot`, inside the engine's own process, stores it (the engine's debt T41). Asked for as R15 in
   `docs/engine-requests.md`.
5. **The payment provider is Batteries or a clearinghouse.** Nothing in the engine speaks to PymtHouse.

**Jobs**

6. **No progress, no events, no webhook.** Poll, honouring `Retry-After`.
7. **A running job cannot be cancelled**, so "stop" can only mean stop waiting.
8. **An async submit does not check the app.** A typo waits an hour.
9. **An async result is at most 16 MiB and is paid for even when it is too large to keep.** A video is larger. It works
   only with runners that answer with a URL, whose file has to be copied before it expires. An instance can raise the
   limit, and the engine keeps it in its database.
10. **Immediate answers are kept nowhere.** The client holds the only copy.
11. **An operator cannot see anyone's result.** Only the owner's own key reads it.
12. **`POST /v1/jobs` returns the runner's raw answer.** The job id is only in a header.
13. **A new reference is a new command.** A top-up sent again under a new reference is added twice (**recorded**). Ours
    takes its reference from whoever asked, keeps it until the top-up is confirmed and repeats with it, so it is
    added once (**recorded**: a lost answer then a repeat, one addition; one still running then a repeat, one
    addition). Issuing a key and giving a first allotment still make one per call in `operator/live.ts` and
    `provider/batteries.ts`. An allotment is caught by `already_allotted`, and a repeated key issue answers without
    its token, so a new reference is the right one there.
14. **Persistent apps are unusable**, and a plain job to one may reserve a paid session (5.2).

**Lists**

15. **`GET /v1/jobs`**: a time cursor only, no filter, no total. Two jobs in one microsecond can be split across pages
    and one lost.
16. **`/v1/costs/projections`**: 25 rows, no paging. A longer history is one call per job.
17. **`/v1/clearinghouse/actors`**: up to 1000, no cursor. **Keys and tenants**: no paging.
18. **No balances in lists.** One allowance call per person.
19. **`/v1/costs/summary`**: no time series and no per-person breakdown. One call per bucket.

**Catalog**

20. **An offering's identity is `(app, currency, unit)`.**
21. **No description, schema, model or example on an offering.** `Runner.metadata` is a string whose shape varies.
22. **No quote.** A `seconds` rate has no total until the job ends.

**Money**

23. **`fee_usd`, every `Allowance` amount, `provider_spent` and `balanced` can be `null`.** Show unknown, not zero.
24. **One grant per tenant.** Several named pools are not possible inside one instance.
25. **Batteries' refusal has no code.** Running out of grant is `409` with words to match on.
26. **`allotted` is true for a revoked allocation.** Use `allocation.status`.
27. **A paused allocation and a bad payment key read the same**: `not_authorized`.

**Errors**

28. **Two envelopes**, and a `code` on some errors only. A cancelled job's 410 has none where an expired one's does.

**Coming, and breaking.** Mike's answers of 12 and 13 November lock these for later in M4
(`docs/design-docs/m4-decisions.md`, `docs/design-docs/m4-guides/index.md`). None is in the pin.

| Ticket | Decision | What |
| --- | --- | --- |
| ISS-29 | D72 | `GET /v1/me`. Errors become RFC 9457 problems with a stable `code`. Lists page with an opaque cursor and a `Link` header, and `before` stays a date filter |
| ISS-28 | D71 | `category` and `recovery` on every problem |
| ISS-46 | D75 | The events feed, pulled, with sequence numbers. No `job.started`, so still no progress |
| ISS-27 | D70 | Persistent sessions: the HTTP, SSE and WebSocket proxy, mode `session` on the job, `start` and `end` frames on a relayed socket |
| ISS-33 | | The admin kind from a dedicated token claim |

---

## 10. Not verified

- **Anything that reaches a runner.** No job was dispatched to one here: a succeeded async job, its stored result, a
  running job's states, failover, streaming, the cost of a paid job and the signer's refusals are from the source.
- **On the live instance**, the engine's log on 29 November showed three immediate chat jobs answered 200, each with a
  payment challenge (134 to 155 ms), a signature (13 to 43 ms) and a runner's answer (779 to 998 ms). Their cost
  records were not read.
- The `work` and `clearinghouse` roles, the private listener and JWT: not started.
- `413`: the engine closed the connection on a 17 MiB body before the test client read an answer.
- `LPB_AUTO_MIGRATE` from a database made at the old pin: not tried. The Railway engine began with an empty one.
- 2.6's third probe for an actor, an auditor and a clearinghouse admin.
- The planned work at the end of section 9 is from the engine's design documents, which say what was agreed, not
  what is built.
