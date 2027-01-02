# API keys people make

Approved on 4 December 2026, A1 to A10 as recommended, with one addition from the owner (A11). What is built is
recorded at the end.

## Why

The instance on Railway is used by a few testers who are developers. The Developers page lets them make an
API key, and the key does nothing, because `listApiKeys`, `createApiKey`, `revokeApiKey` and `verifyApiKey`
are mocks that keep keys in one process's memory. This plan makes a key work on an instance that runs on the
network. A tester makes a key, calls `/api/v1` or connects an agent to `/api/mcp` with it, and what they run
spends their own allowance.

## 1. What is true today

### 1.1 The engine at the pin (`4b900e4`)

Read from `docs/contracts/access.md` and `docs/generated/openapi.json` at that commit.

- An engine key is `lpk_…`. `POST /v1/keys` issues one with an admin key, for a `kind`, an `actor_id`, a
  `tenant_id`, a `label` and a required `operation_ref`. The answer (`IssuedKey`) carries the token once. The
  engine keeps only its hash.
- `AccessKey` has `key_id`, `kind`, `actor_id`, `tenant_id`, `permissions`, `label`, `created_at` and
  `revoked_at`. It has no last-used time and no expiry.
- `GET /v1/keys` lists a tenant's keys and takes no filter by actor. `POST /v1/keys/{key_id}/revoke` answers
  204 and the token is refused from then on. `rotate` replaces a key at once with no overlap.
- An actor may hold any number of keys. Each one runs jobs and reads that actor's own jobs, costs and
  allowance, and spends that actor's allocation.
- Nothing tells a caller which actor a token belongs to. `GET /v1/me` is planned upstream (R3, Q35) and is
  not at the pin.
- The contract's own boundary is that an end user never needs an engine key. `lpk_` keys are for standalone
  callers and operators, and an enterprise backend calls the engine for its users.

### 1.2 The instance

- At sign-in the instance gives each person an engine actor (its id is their Keycloak user id), an
  allocation out of the instance's grant, and one actor key labelled "Issued at sign-in"
  (`packages/api-client/src/builder-access.ts`, `apps/web/lib/builder-keys`). The key is kept sealed with
  `SESSION_SECRET` in `builder_keys`, one row a person, and carried in the session. `keptBuilderKey` reads it
  back for following a person's jobs while they are away (`docs/generation.md`, G10).
- `authenticate` (`apps/web/lib/public-api/auth.ts`) takes a bearer token in this order. The operator API
  token, an operator phone's session, a phone's session, then a user's API key through `verifyApiKey`. A key
  that verifies gets a client with **no person and no engine key** (`apiFor(null, …)`), so inside the API
  client it acts as the demo user and anything paid is refused. `account` is null for it, so the nine
  operations that need a signed-in person refuse it with `account_required`.
- `/api/mcp` authenticates the same way and offers the same operations as tools.
- Keys were made and revoked only on the web until 1 January 2027 (section 17), through server actions (`createApiKeyAction`,
  `revokeApiKeyAction`). There is no key operation in `/api/v1`, so a key cannot make or revoke keys.
- The mock mints keys that start `lpk_`, the engine's own prefix. `MOCK_ONLY_DEMO_KEY` is
  `lpk_mock_only_demo_key` and is accepted only when `MOCK_ONLY=1`.
- Every instance has a database, its own Postgres or the one it runs inside itself.
- The operator console's Keys page and the person page list **engine** keys (`listAccessKeys`, reader
  token), which today are the "Issued at sign-in" keys and the instance's own.
- Suspending a person pauses their allocation and ends their phones' sessions. Their browser session carries
  on and the engine refuses their paid work.
- Workspaces are mocked. With Clearinghouse Batteries the provider reports `features.workspaces: false`, so
  the live instance has none.

## 2. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| A1 | What is a user's API key? | A key the instance issues and checks itself. It names a person, and the instance spends with the engine key it already keeps for that person. The engine is not asked for a key per API key. Section 3 compares this with handing out engine keys. |
| A2 | The kept engine key was approved for following a person's own jobs while they are away (G10). An API key call uses it too, with no session open. Is that wider use approved? | Yes. It is the same person's key spending the same person's allocation, and only a request that carries a key they made reaches it. |
| A3 | What may a key do? | Everything a signed-in person can do in their personal account through `/api/v1` and MCP (capabilities, generations, the library, uploads, conversations, balance, usage). Nothing about the account itself. The nine person-only operations stay refused (`get_me`, `list_accounts`, `switch_account`, `list_devices`, `revoke_device`, `end_device_session`, `delete_account`, `report_character`, `block_character`), and a key can never make or revoke keys. No narrower scopes in this work. |
| A4 | What does a key look like? | `lpi_` and 43 random characters (32 bytes). Not `lpk_`, so nobody mistakes it for an engine key and a leaked one is recognisable. The mock mints `lpi_` too so the screens match. `MOCK_ONLY_DEMO_KEY` keeps its value. |
| A5 | What happens to keys when a person is suspended? | They stop working and are kept. Resuming the person brings them back. Phones are signed out for good at suspension because signing in again is easy. A key lives in someone's script, so ending it for good would outlast the suspension. |
| A6 | And at account deletion? | Every key row of that person is deleted, in the same step that forgets their engine key. |
| A7 | What does the operator see and do? | The console's Keys page gets a second list, the API keys people made, with the person, the key's name, its first characters, when it was made and last used. An Owner and a Member can revoke one. A Viewer reads. The person page shows that person's. The operator never sees a key itself, since the instance doesn't have it. Web only for now. |
| A8 | Limits. | 20 active keys a person. 120 requests a minute a key, counted the way the console's phones are (`operatorDevices.allow`). The balance and the four-jobs-in-flight rule (G9) bound spending as they do for a signed-in person. No expiry date in this work. |
| A9 | Workspace keys on a live instance. | Built, and off with workspaces (`docs/workspaces.md`, section 11.11). In the team's workspace a key is its person's, with that workspace in `workspace_id`. In a customer's it is the workspace's: `user_id` and `workspace_id` both name it, and `made_by` says who made it. |
| A10 | Paid testing. | Everything in section 8 up to the last step is unpaid. The proposal for the last step is one picture (2 credits, about $0.02 wholesale) started with a key on the Railway instance from the owner's own account, asked for separately when slice 2 is deployed. |
| A11 | Should the instance record which key started a generation? Added at approval. | Yes, from the first key on. A nullable `api_key_id` on the generation's row, written in slice 2. It can't be filled in later for jobs already run. No screen reads it yet. |

## 3. A1 in full. Two ways to make a key real

**Option A, an engine key for each API key.** The instance asks the engine for another actor key for the
person's actor and shows the `lpk_` token once.

**Option B, an instance key.** The instance makes a random token, keeps its hash, and maps it to the person.

| | A. Engine actor key | B. Instance key (recommended) |
| --- | --- | --- |
| Standing rule that no builder key reaches a browser or a phone | Broken. The Developers page would show an engine key in the browser, and the person would hold it. | Kept. The token is not an engine credential. |
| What the key opens | The engine itself. If the engine's address is reachable, the holder can submit jobs straight to it and go round the instance. That skips which capabilities the operator offers, content settings, the four-in-flight limit, the price check before a job, and the library record. | The instance's API and MCP only. Every call passes through the same API client the screens use. |
| Finding the person from a token | The engine has no "who is this" at the pin, so the instance would keep a hash-to-person table anyway. | The same table, and it is the only thing needed. |
| Whose allocation is spent | The person's, because the key is for their actor. | The person's, because the instance sends their kept key. |
| Revoking | An admin-token call to the engine, plus the instance's row. Two places that can disagree if one call fails. | One row in the instance's database, at once. No engine call and no admin token. |
| Shown once | Yes, by the engine. | Yes. The token exists in the clear only in the answer to "create". |
| Stored | A hash and ids. No usable secret. | A hash and ids. No usable secret. The kept engine key is the one already in `builder_keys`. |
| Engine rebuilt, or a key rotated there | Every API key dies and each person must make new ones. | API keys survive. The person's engine key is replaced at their next sign-in, as today. |
| Last used | Not in the engine. The instance would record it. | The instance records it. |
| Which key ran a job, in the engine's records | Visible, since each key is its own credential. | Not visible. The engine sees the person's one key. The instance could record the key on its own generation row later. R10 already asks the engine for this. |
| Admin token use | One write for each key made and each key revoked. | None. |
| Workspaces, and a move to PymtHouse | Tied to engine actors and to one provider's shape. | The key points at an account id in the instance. Whichever engine credential that account has is looked up when the key is used. |

B is recommended. `/api/v1` and MCP are the instance's own surface. Most of what they offer (the library,
conversations, uploads, generations as the instance records them) does not exist at the engine, so the
credential for them is the instance's to issue. B also adds no engine token to any browser, uses no admin
token, and has one place to revoke.

What B gives up is per-key attribution at the engine. For a few testers on personal accounts that costs
nothing today. The instance records which key started a generation on its own row (A11), which is enough to
answer "what did this key run" later. Issuing one engine key per API key and keeping it sealed would give
the engine the same knowledge, and is not in this work.

## 4. How a request is authenticated, and whose allowance it spends

One path for `/api/v1` and `/api/mcp`, since both call `authenticate`.

1. The bearer token is tried as today, in the same order. A token that starts `lpi_` is looked up by its
   hash in `api_keys`. The hash is an HMAC keyed with `SESSION_SECRET`, as phone sessions are, so the table
   alone opens nothing and the lookup's timing tells a caller nothing.
2. No row, or a revoked one, is a 401, the same answer as a wrong key today. A row that is held because its
   person is suspended is a 403 with `account_suspended`, so a script can say why.
3. The row names a person by their id. The instance reads that person's kept engine key with
   `keptBuilderKey` and builds the API client as it does for a session (`apiFor(person, "offered", null,
   false, builderKey)`). From there every operation runs exactly as it does for that person signed in. A
   job is submitted with their engine key and the engine debits their allocation.
4. `account` stays null for a key, which is what keeps the person-only operations refused (A3).
5. The key's `last_used_at` is written at most once an hour, so most requests write nothing.
6. The `lpi_` token is never sent to the engine, never logged, and never stored.

**The person's name.** The API client is given `{ id, name }`. The name is read from the identity provider's
directory (`peopleDirectory`) and held in memory for a few minutes. It is never written to the database.
Where no directory answers, the name is empty, and only things that record an author would show it (a
character made with a key, which is still mock data).

**Generation.** `create_generation` with a key is the ordinary path. The generation row belongs to the
person, the job runs on their engine key, the instance follows it and copies the result into their library
with the kept key, and `get_generation` with the same key or in the browser shows it. That removes the line
in `docs/generation.md` section 15. Prices, the refusal when the balance is short, the four-in-flight limit
and giving back a failed job's fee all apply unchanged, because they live in the API client.

**Uploads and the library.** A personal key has a person behind it now, so `request_upload` and
`search_library` work for it and the `account_required` refusal for a personal key goes.

**Reports.** An app passes on what its own users report with `report_result` (`POST /library/{id}/report`), where the id
is the generation's `media_id`. `end_user` is the app's own id for that user, so two of them count as two reports; it
should not be a name or an email. The report is in the console's Reports, with the key's name and whose it is, and the
team is alerted. `get_result_report` answers `open`, `dismissed` or `removed`; when it is `removed` the app deletes its
own copy. `report_reply` (`POST /conversations/{id}/messages/{message_id}/report`) does the same for one of the agent's
replies, which is only ever `dismissed`. The app has to tell its users that the people who run the instance will see what they report.

**When the kept engine key is missing or dead.** A person with no kept key (the provider can't open a budget,
or `SESSION_SECRET` changed) reads and lists with their API key, and anything paid is refused the way it is
for a signed-in person with no key. If the engine no longer accepts the kept key, paid calls fail until the
person signs in again, which replaces it. An API key call does not issue engine keys by itself. Changing
`SESSION_SECRET` also ends every API key, as it ends every phone session.

**A pause made at the engine and not through the console** does not hold a person's API keys. The engine
still refuses their paid work, and free reads carry on, as in their browser.

## 5. What is stored

One table, migration `0014_api_keys`.

| Column | What it is |
| --- | --- |
| `id` | `key_…`, the id the screens use |
| `user_id` | The person's id at the identity provider. An opaque id, as everywhere else |
| `workspace_id` | The workspace it spends from (A9). Null for a person's own account |
| `label` | The name the person gave it, 1 to 60 characters |
| `prefix` | `lpi_` and the first four characters, for display |
| `token_hash` | HMAC-SHA-256 of the token with `SESSION_SECRET`. Unique |
| `created_at`, `last_used_at` | |
| `revoked_at`, `revoked_by` | `revoked_by` is `owner` or `operator`, so the page can say who |
| `held_at` | Set while the person is suspended (A5) |

`generations` gains `api_key_id`, null for a generation started by a signed-in person (A11, slice 2).

Indexes on `token_hash` (unique) and (`user_id`, `created_at`). No name, no email, no engine key and no
token. A copy of the database runs nothing.

## 6. What changes in the API client

- A new `ApiKeyStore` interface and a small service beside it in `packages/api-client/src/api-keys.ts`
  (mint, verify, list, revoke, hold, release, delete a person's). Hashing is passed in, so the package holds
  no secret. `apps/web/lib/api-keys` gives it the Postgres store, the way `apps/web/lib/builder-keys` does.
- `createApiClient` takes an optional `apiKeys`. With it, `listApiKeys`, `createApiKey`, `revokeApiKey` and
  `verifyApiKey` use the store and answer `source: "live"`. Without it they are the mocks they are today.
  `apiFor` passes the store unless the instance is mock-only.
- `createApiKey` on the live path refuses over the limit, keeps a workspace's keys apart from a person's (A9), and reads the
  person's allocation once to make a held key for someone who is suspended.
- `ApiKey.status` gains `"suspended"`. `VerifiedApiKey` gains `user_id` (null from the mock, which has no
  person behind a key). Nothing else about the shapes changes, and the Developers screen needs one more
  badge.
- The operator client gains `listUserApiKeys()` and `revokeUserApiKey(id)`. They read and write the
  instance's table and use no engine token. In mock-only mode they answer from the mock's keys.
- Suspending and resuming (`setUserStatusAction` and `operator_set_user_status`) also hold and release the
  person's keys. Both account deletion paths also delete them.

## 7. What the screens show

**Developers, API keys.** The same screen. Rows are real and survive a restart. Each shows its name,
`lpi_AbCd…`, when it was made and when it was last used (to the hour). A new key is shown once in the sheet
that exists today. Revoked keys stay listed for 30 days, marked "Revoked", or "Revoked by the service" when
an operator did it. While the person is suspended each key is marked "Suspended" and a line above says keys
work again when the account does. At 20 keys the New key sheet says why it won't make another. Not on
phones, as today.

**Developers, overview.** The curl and MCP examples already send `Authorization: Bearer $API_KEY`. No
change beyond checking that each one runs against a real key.

**Console, Keys.** The existing table is headed "Engine keys". Under it, "API keys people made", newest
first, with the person's name read from the directory, the key's name, first characters, made, last used and
status. Revoke for an Owner and a Member (`manage_keys`), with the confirmation the engine keys have.
Loading, empty ("Nobody has made a key yet") and error states.

**Console, a person's page.** That person's API keys in the same form, beside the engine keys already there.

`docs/ui-actions.md` and `docs/data-sources.md` get the new rows, and the "Instance API and MCP" paragraph in
`docs/data-sources.md` is rewritten.

## 8. Mock-only mode

Unchanged. With `MOCK_ONLY=1` no store is passed, so keys are held in memory, the three sample keys are
listed, workspace keys work as they do, `MOCK_ONLY_DEMO_KEY` is accepted, and a key has no person behind it.
The types are the same ones the live path answers with. The only visible difference is that a key made in
mock-only mode starts `lpi_` (A4). Nothing made up is written to the database.

## 9. Tests, and what can be checked without spending

**Unit, in `packages/api-client`.**
- The key service over a memory store. A token has the right form, only its hash is stored, a wrong or
  revoked token doesn't verify, a held one says so, the limit refuses the 21st, last-used is written once an
  hour, revoking someone else's key is refused.
- `createApiClient` with and without a store. Live source with one, today's mock without, the same shapes
  from both, and `MOCK_ONLY=1` forcing the mock.
- The operator client's two functions, and the role rule (a Viewer cannot revoke).

**With a test database, in `apps/web` and `packages/db`.**
- The migration, and the Postgres store (as `builder-keys/postgres.test.ts` does).
- `authenticate`. A real key gives a caller with the person, their kept engine key and no `account`. A
  revoked or unknown key gives none. A held key is refused with `account_suspended`. The person-only
  operations refuse a key.
- `/api/mcp` with a key (`initialize`, `tools/list`, one `tools/call`).
- Suspending holds and resuming releases. Deleting an account removes the rows.
- No test output or log line contains a token.

**Unpaid, by hand, against a stand-in engine on localhost.** The instance run with `INSTANCE_CONFIG_JSON`
and a scratch `DATA_DIR`, so the live config is never touched. Sign in, make a key, then with curl list
capabilities, read the balance, start a generation and poll it, and connect an MCP client. The stand-in
records what it received, which shows that jobs arrive with the person's engine key and that the `lpi_`
token never leaves the instance. Revoke the key and see 401. Restart the instance and see the keys still
there. Screenshots of the Developers keys page and the console's Keys page in dark, light and at mobile
width, reviewed against `docs/design-brief.md`.

**Unpaid, against the pinned engine run locally.** The same steps as far as reads go (`GET /v1/jobs`, the
allowance), which cost nothing. A job there needs a runner and a funded allocation, so it is left to the
stand-in.

**On the Railway instance, each step asked for first.** After the merge that deploys slice 2, make a key in
the owner's own account and run the free reads and an MCP `tools/list`. Then, only with a separate yes, one
picture started with the key (A10).

## 10. Slices

Each is one commit and one pull request. Merging any of them deploys to the live instance, so each waits for
the owner's go-ahead before it is opened and again before it is merged.

1. **`feat(api): add the api_keys table and the key service`**. Migration, schema, the store interface, the
   service and its memory and Postgres stores, with their tests. Nothing calls it yet, so nothing changes on
   the instance.
2. **`feat(api): make API keys from the Developers page work`**. The four client functions go live behind
   the store, `authenticate` gives a key its person and their engine key, the key's id on each generation it
   starts (A11), the rate limit, holding keys at
   suspension and deleting them with the account, the Developers screen's new states, and the docs
   (`data-sources.md`, `ui-actions.md`, `architecture.md`, `database.md`, `generation.md` section 15). This
   is the slice that makes a tester's key work. Suspension and deletion are here and not later, so no key
   exists on the live instance before they cover it.
3. **`feat(console): show and revoke the API keys people made`**. The operator client's two functions, the
   Keys page's second list and the person page.

## 11. What this does not do

- Scopes, read-only keys or an expiry date.
- A usage page by key. The instance records the key on each generation it starts (A11) and nothing shows it
  yet. The engine sees one key a person, and R10 already asks for a member or key reference on a job.
- Key operations on phones or over MCP. Studio alone has them in `/api/v1` (section 17).
- Anything for the engine maintainer. Nothing in this plan waits on the engine, so
  `docs/engine-requests.md` is unchanged.

## 12. Shared keys

Added on 15 December 2026 (H16 of `docs/owner-and-merchant.md`). A key above belongs to a person. A shared key
belongs to the instance, for an app or a backend.

- **It has an account of its own on the engine**, named `shared-key-` and a random id. The engine doesn't
  interpret an `actor_id`, so this needs nothing new of it (Q48). The account gets a budget out of the funding
  and an engine key through the same code as a person signing in (`builder-access.ts`), and that engine key is
  kept sealed in `builder_keys` under the account's id.
- **It is a row in `api_keys`** whose `user_id` is that account and whose `made_by` is whoever made it
  (migration `0023_shared_keys`). `isSharedAccount` is how everything tells the two apart.
- **It outlives whoever made it.** Suspending them doesn't hold it. Deleting their account clears `made_by`.
- **Only an Owner makes, funds or revokes one** (`manage_keys`). Everyone with a role sees them.
- **Revoking is for good.** The engine key is revoked, and the allocation too, which returns what is unspent to
  the grant. If the engine doesn't answer then, the key is still refused here, and the server's log names the
  account whose budget wasn't given back.
- **If the engine refuses half way**, the account is closed again and no key is made.
- It is refused by the operations that need a person, as a person's own key is.
- In development, `BUILDER_API_KEY` doesn't stand in for a shared key's own engine key.

It is offered where budgets come from Clearinghouse Batteries, and on sample data. Elsewhere only personal
keys are. It says which key ran a job, and not which of the owner's users it was for: that needs R10. Its
limits are its own (section 13).

Tested against a stand-in for the engine's routes. **Not run against a live engine**, where making one moves
real funding.

## 13. A shared key behind a big app

Added on 25 December 2026. The owner asked what it would take for a company with its own app, its own sign-in and
many users to use an instance as its video backend, with one shared key on its server. Three things stood in the way, and
a fourth followed on 26 December 2026.

| What | Was | Is now, for a shared key |
| --- | --- | --- |
| Requests | 120 a minute | 3,000 a minute |
| Generations waiting or being made at once (G9) | 4 | 100 |
| Failures given their money back in a day (G7) | 10 | 1,000 |
| Knowing that one has ended | Asking `get_generation` again and again | The instance calls the app's server |

A person's own key, and an agent, keep 120, 4 and 10.

**Limits.** They are in the instance's config, `api.sharedKeys.requestsPerMinute`, `api.sharedKeys.atOnce` and
`api.sharedKeys.giveBacksPerDay` (`sharedKeyLimits`), and apply to each shared key by itself. Requests are counted in
each server's memory, as before. The engine's own queue holds 1,000 jobs for everyone on it, which is the most `atOnce`
takes. A `429` with `rate_limited` now has a `Retry-After`.

**Why giving back has a limit at all.** A failure's fee is given back out of the instance's funding, on top of the
key's budget, so the budget doesn't bound it: whoever can make paid jobs fail could go on until the funding is gone.
The limit bounds that, for each shared key by itself, over any 24 hours. The first real video cost 15 credits, which is
$0.15 at 100 credits to the dollar. At that price a shared key can now be given back $150 where it was $1.50. The limit
counts failures and not money, so an owner whose app makes dearer videos, or who wants less at stake, sets a lower one.
A failure past it isn't given back later either: the server's log names it, and the owner tops the key up by hand or
doesn't.

**Notices.** An Owner gives a key one address, on the API page. When a generation the key started after that succeeds,
fails or is cancelled, the instance sends the address a `POST`:

```json
{
  "type": "generation.succeeded",
  "timestamp": "2026-12-25T12:00:00.000Z",
  "data": { "id": "gen_…", "state": "succeeded", "media_id": "med_…", "failure_code": null }
}
```

- `type` is `generation.succeeded`, `generation.failed` or `test`, whose `data` is null. A cancelled one is
  `generation.failed` with `failure_code` `cancelled`.
- The app then reads `GET /api/v1/generations/{id}` once. The notice doesn't hold the prompt or a link to the result.
- It is signed as [Standard Webhooks](https://www.standardwebhooks.com) describes, in `webhook-id`,
  `webhook-timestamp` and `webhook-signature`, so its libraries check it. The secret is shown once. A new address has a
  new one.
- Any 2xx within 10 seconds is an answer. Otherwise it is sent again after 1, 5, 30, 120 and 360 minutes, with the
  same `webhook-id`, and then given up. The same notice can arrive twice, so a receiver ignores an id it has seen.
- A notice can arrive before the answer to the request that started the work. A receiver that doesn't know the id yet
  answers with an error, and is told again.
- Stopping a key's notices drops what was still to be told, so an address given later isn't sent old news. Changing
  the address drops nothing: the new one is told.

**How it runs.** Nobody reads these generations, so the server follows them itself every 5 seconds
(`lib/key-notices/watcher.ts`), and tells of what has ended in the same round. On a host where a scheduler runs the
rounds (`CRON_SECRET`), both happen once a minute. A generation that is to be told of is marked as it starts
(`generations.notice_at`), so a restart loses nothing.

**What an address may be.** It is typed by an Owner of the console, who may not hold the host, so it must not become a
way to reach what only the host can. `https` alone, by name and never by number. The name is looked up for each call,
every address it has must be on the public internet, and the connection is made to exactly what was looked up. No
redirect is followed. Only the status of the answer is read. The address and the secret are kept sealed, and only the
host is shown. So an app on the instance's own private network can't be told, and goes on asking.

**Why the address is on the key and not in each request.** A key that leaks could then point the instance at any
address, and the owner would never see where notices go.

**Not in this.** Usage for each of the app's customers (since built: `docs/customer-costs.md`), making shared keys without an Owner, and notices for personal keys.

**Checked.** Tests of the limits, of sending, trying again and giving up, of the address rules against a real local
server, of who is given back how much, and of the stores over Postgres and memory. The page by hand on sample data.

**Live check, 26 December 2026.** On the Railway instance, approved by the owner: a shared key with a $0.50 budget, a
test notice, then one 5-second video for 15 credits, as quoted. One notice arrived, 5 seconds after the video was done
and 33 after it was asked for, and agreed with the API. It was signed, but the signature wasn't checked there.

## 14. What a person's key may spend

Added on 27 December 2026, after the owner called a key with no limit "a pretty big hole". A person's own key can have a
monthly and a daily limit (UTC), as a connected agent can, by the same rules and code (`docs/agents.md`, "What an agent may
spend").

- **A new key starts at $5 a month, or its worth in credits.** The New key card offers $5, $25, $100 and no limit. Any
  other amount, and a daily limit, are under Edit in the key's menu. A key made before this has none until its person
  sets one, so nothing already running stops.
- **With a limit, a key makes only what has a price first.** `POST /run` and the rest marked `unpriced` are refused with
  `key_limit_unpriced`. The example call given with a new key is one that works with its limit.
- `GET /balance` and a quote carry `key_limit`, and a refusal is `key_limit_reached`. OpenAI's and fal's formats hold to the
  same limits, and are refused with a 402.
- What a key starts is counted with or without a limit, so one set later in the month counts from the start of it.
- **A shared key has neither.** It has a budget of its own, which already stops it (section 12).
- Only the key's person changes its limits. Whoever runs the instance can revoke it.
- Kept in `api_keys` (`limit_credits`, `daily_limit_credits`) and `api_key_spending` (migration `0046_api_key_limits`).

## 15. When a key ends, what it may run, and replacing it

Added on 31 December 2026, at the owner's request. All three are for a person's own key and for a shared one, and all are
optional: a new key has no end date and may use every model unless its maker says otherwise, and no key made before changed.

- **An end date.** The key works until the end of that day where its maker is, and is then refused with `key_expired` (401).
  It stays on the list as Ended until it is revoked, and moving the date makes it work again. A date that has passed is refused.
- **A list of models.** A name on it covers every size the model is sold in. Anything else is refused with
  `key_model_refused` (403) before it is priced or paid for, and isn't listed for the key: `GET /offerings`, `GET /models` and MCP show
  only what it may use. OpenAI's and fal's formats answer 404, as they do for a model a key has no access to. The gate is
  `offers` in `createApiClient`, so it holds for generations, quotes, `/run`, the agent and live sessions alike. Calls that
  choose their own model (`start_call`, `understand_video`) are refused to any key with a list, since it couldn't be shown to be kept to. An empty list is refused: it would
  read as every model.
- **Replacing it.** The key gets a new secret and keeps its name, limits, list, budget and history, so nothing is set up
  again. The old secret stops at once, or works for another 24 hours when it is asked to. Revoking or holding the key stops both, and
  replacing it a second time stops the one before last. The new secret is shown once.
- Only the key's person changes or replaces it. A shared one needs `manage_keys`, and the change is on the Activity page.
- A key can't do any of this to itself or to another: none of it is in `/api/v1` or over MCP.
- Kept in `api_keys` (`expires_at`, `models`, `previous_hash`, `previous_until`, migration `0052_key_bounds`).

## 16. Rules for everyone's own keys

Added on 31 December 2026, at the owner's request. An owner can hold every personal key to a limit for the month, a
longest life and a list of models. Each is optional, and with none set nothing is different.

- **Stricter only.** A key is held to the stricter of the rule and what its person chose. Asking for more is refused, with
  why. Shared keys are the owners' own, each with its own budget, and aren't held to the rules. Neither are connected
  agents, which have limits of their own.
- **Laid over, not written in.** No key is changed when a rule is. `heldTo` (`packages/api-client/src/key-rules.ts`) is
  applied each time a key is read, so a rule holds for keys made before it from their next request, and what a person
  chose comes back when it goes. If the rules can't be read, no key works: going on without them would let keys do more.
- **Days.** A key's days start when it is made, when it is replaced, or when the rule was last changed, whichever is
  latest. So a rule never stops a key the moment it is saved, but shortening one also gives older keys that many days from then.
  A key that ran out of days works again once it is replaced. One past a date its own person chose needs a later date first, as before.
- **Models.** A key whose list has nothing in common with the rule's runs nothing.
- **The month's limit** is checked where the key's own is, in the same statement. A key with any limit can only make things
  that have a price before they start, so this rule stops `/run` for personal keys, and the sheet says so.
- Only an owner sets them (`manage_keys`), with a recent sign-in, and the change is on the Activity page.
- Kept in a row of `instance_settings` (`key-rules`). `api_keys.replaced_at` came with it (migration `0055_key_replaced_at`).

## 17. Making keys in Studio

Added on 1 January 2027. The owner pressed API in the desktop app and was thrown into the browser, and asked that customers can
make a key in Studio. So the API page is one of Studio's own, `/studio/api`, for everyone who uses it, owners included. It has the
person's own keys, or their workspace's. Shared keys, everyone's keys and the rules stay in the console.

- **Only Studio.** Six operations in `/api/v1` list, make, change, replace and revoke keys and take a confirmation. They answer
  Livepeer's own Studio (the instance's, the desktop app, and the hosted one an owner allows) and refuse everything else with
  `studio_only`: another app an owner trusts, an agent, a phone, a key, and a browser's own session. They aren't tools over MCP.
- **Confirm it's you.** A new secret, made or replaced, needs someone who signed in or confirmed in the last 15 minutes
  (`KEY_MINUTES`), or it is refused with `confirm_first`. Listing, changing and revoking need nothing more. So a Studio session that is
  stolen or left open can't be turned into a key that outlives it.
- **How they confirm.** Studio sends them to `/connect/approve` with `purpose=confirm`, which has them sign in again unless they did in
  the last 5 minutes, and sends back a sealed code. The code says who signed in and when, works only for the Studio that asked
  (PKCE), signs nobody in, and is handed in at `POST /api/v1/keys/confirm` with the sign-in Studio already has. Confirming
  as someone else is refused. Who is signed in to Studio and which account they work in stay as they were.
- **On a computer** the page also asks "Let Livepeer Studio make API keys?", since any program there could have opened it.
- A code can be handed in twice, and says the same both times: the 15 minutes run from the sign-in, not from the code.
- `/developers` leads to `/studio/api` where there is a Studio. So do its Playground and Models, which are
  tabs beside Keys wherever Studio runs, the desktop app included. A run there spends the person's own balance, as Create does,
  and needs no confirming.
- A gateway from before this answers 404, and Studio then links to that gateway's own page.

## 18. A new key's first call

Added on 1 January 2027. Whoever makes a key goes off to use it and has to guess whether it worked. Now the page they made it on
says so.

- **What is kept.** `api_keys.first_call` (migration `0056_key_first_call`): when, which model, the credits charged, and the reason when
  nothing ran. Never the prompt, the request or what was made. It is noted only in a key's first 24 hours, so an old key costs no
  extra write, and it doesn't change after a call that made something.
- **What counts.** Every way in runs an operation, so REST, OpenAI's format, fal's and MCP all count. `create_generation` and
  `run_capability` are what a key is for. A call that reads something shows that the key works, and is kept only until there is more to
  say. A refusal gives way to a call that ran. A request that fits no operation, or is over the rate limit, isn't noted.
- **A call never waits on it failing.** If it can't be kept, that is logged and the answer is the same.
- **On the page.** After Copy key the card says the key is ready, and nothing about waiting: many people make a key for later. After
  "Copy it in a call instead" it says "Waiting for your first call", since they are about to run it. Either way, the call shows when it
  arrives: what ran and its cost, or why it didn't, in the first sentence of the reason the caller got. Closing the card moves the
  line to the key's row. A key nobody has used says "Not used yet".
- **How it knows.** The page reads the list of keys every 3 seconds, for up to 30 minutes, only while it is being looked at. There is
  no new operation. A gateway from before this has no `first_call` and the page then shows nothing of it.
- **Shared keys** in the console do the same. Where people buy credits their line has no cost, because their budget is in dollars at the
  network's price.

## Built so far

**Slice 1, 4 December 2026.** The `api_keys` table (migration `0014_api_keys`), the key service and its
store interface (`packages/api-client/src/api-keys.ts`), a memory store for tests and the Postgres store
(`apps/web/lib/api-keys/postgres.ts`). `ApiKey` gained the `suspended` status and `revoked_by`. Nothing calls
the service yet, so the Developers page and `/api/v1` behave as before and keys there are still the mock's.
The migration adds one empty table when it deploys.

Checked with the service's tests over the memory store, and one set of store tests run over both the memory
store and Postgres. Nothing was run against an engine or the Railway instance.

**Slice 2, 4 December 2026.** A key made on the Developers page works.
- `listApiKeys`, `createApiKey`, `revokeApiKey` and `verifyApiKey` use the instance's store whenever the
  instance is not mock-only (`apps/web/lib/api-keys`). In `MOCK_ONLY` they are the mock's, which now mints
  `lpi_` keys.
- `authenticate` gives a key its person, their kept engine key and the key's id. `account` stays null.
- `generations.api_key_id` (migration `0015_generation_api_key`) keeps which key started a generation (A11).
- 120 requests a minute a key, counted in the process's memory and not in the database as the phones' limit
  is. A write on every request is too much for a limit whose job is to keep one script from crowding others.
- Suspending a person in the console or with `operator_set_user_status` holds their keys, and resuming
  releases them. Both ways of deleting an account delete its keys. A key made while suspended is held.
- `/api/mcp` says why a suspended or rate-limited key was refused. It answered every refusal the same before.
- The Developers screen shows "Suspended" and "Revoked by the service", lets a suspended key be revoked, and
  shows the server's reason when a key isn't made.

Not as planned.
- The person's name is read from sign-in only where sign-in is Keycloak. With the test sign-in it is empty.

Checked.
- Unit and route tests, among them the API route and the MCP route called with a real key against a test
  database. Typecheck and every package's tests pass.
- By hand, unpaid, against a stand-in engine on localhost with nothing real behind it, the instance on a
  scratch config and data folder. Signed in, made a key on the Developers page, and with curl read the
  balance, the library and the generations, ran a capability, and connected to MCP (43 tools, none an
  operator's). The stand-in received the job and the balance read with the person's engine key and never
  saw an `lpi_` key. `get_me` was refused with `account_required`. A revoked key and a made-up one got 401.
  After a restart the kept key still worked and the revoked one did not. The server's log held no key.
- The Developers keys page in dark, light and at mobile width
  (`docs/screenshots/developers-keys-live-*.jpg`).

Not checked.
- A generation started with a key end to end by hand. The stand-in had no runner description to make a
  picture from. It is covered by the client's tests over a fake engine, which show the job submitted with
  the person's key and the key's id on the row.
- Suspension by hand. It is covered by tests of the route and of both suspend paths.
- The pinned engine, and the Railway instance. Nothing has been run against either.

**Slice 3, 4 December 2026.** The operator console lists the API keys people made, and can revoke one.

- The Keys page has two lists. "Engine keys" is the list it always had. "API keys people made" is new, with
  each key's name and first characters, the person (a link to their page), its status, when it was made and
  when it was last used. A person's page has the same list for that person, above their engine keys.
- Revoke asks first in a sheet. An Owner or a Member can revoke (`manage_keys`), a Viewer only reads. The
  key's owner then sees "Revoked by the service" on their own page.
- Two operator functions in the API client, `listPeopleApiKeys` and `revokePersonApiKey`. They read and
  write this instance's own table and use no engine token. In mock-only mode they show the mock's keys.
- Names come from sign-in when the page is shown and are not stored. Where sign-in gives no name the list
  shows the person's id.
- Web only, as decided. The phones' console has neither list.

Not as planned.
- A person's page takes its keys from the newest 500 keys on the instance and keeps that person's. On an
  instance with more than 500 keys an older key would be missing from their page. A read for one person
  is a small follow-up when an instance gets near that.
- The key's first characters sit under its name and not in a column of their own. The row was too wide for
  a laptop with "revoked by operator" on one line.

Checked.
- Tests of both functions over the key service, of the role check on the action, and of the name lookup.
  Typecheck and every package's tests pass, and the generated phone files are unchanged.
- By hand, unpaid, against the stand-in engine on localhost with a scratch config and data folder. As the
  test operator, the Keys page and a person's page listed the keys. A key made on the Developers page read
  the balance with curl (200), was revoked from the console, and then got 401. The list said "revoked by
  operator" without a reload.
- The Keys page in dark, light and at mobile width, and a person's page in dark
  (`docs/screenshots/operator-keys-people-*.jpg`, `operator-user-api-keys-dark.jpg`).

Not checked.
- A Viewer's page by hand. The role check is covered by the action test.
- Names from Keycloak by hand. The local run used the test sign-in, so it showed ids.
- The Railway instance. Nothing has been run against it.

**Live check, 4 December 2026 (evening, US time).** On the Railway instance, with a key the owner made on
the Developers page. The owner ran each command in his own terminal, so the key was never in a chat or a log.

- Free. The balance read answered 200 with his own balance. `GET /me` was refused with 403
  `account_required`. `tools/list` on `/api/mcp` listed 43 tools, the same count as the local run.
- Paid, one picture, approved by the owner. `POST /generations` with `text-to-image` was accepted, queued
  and ran. His allowance's spent went from $1.738992 to $1.759038, which is $0.020046, and his credits from
  1,026 to 1,024. So a job started with a key is paid from that person's own allocation.
- The picture was not made. The generation ended `failed` with `outcome_unknown` and "2 credits were
  charged". That is the engine saying the job ended `uncertain`. The same capability ended the same way
  from the studio on 30 November (`docs/generation.md` section 16), when its one runner answered 502 after
  it was paid, so this points at the runner and not at the key. An `uncertain` job is never given back by
  itself.

Not checked on live.
- A picture that arrives in the library from a job started with a key.
- That the generation's row carries the key's id (A11). Tests cover it.
- The engine's own record of this job. It was not read, so the 502 is an inference from 30 November.
- The 43 tools' names. Only the count was seen.

## Sources

- Engine `4b900e4`, `docs/contracts/access.md` (Actor context, DefaultPolicy, Boundaries, Credential
  lifecycle, Example standalone flow, Repeated key commands) and `docs/generated/openapi.json` (`/v1/keys`,
  `AccessKey`, `IssueKeyBody`, `IssuedKey`, `RotateKeyBody`).
- This repo at `c697136`. `packages/api-client/src/index.ts`, `mock/account.ts`, `builder-access.ts`,
  `operator/live.ts`; `apps/web/lib/public-api/auth.ts`, `operations.ts`; `apps/web/lib/builder-keys`;
  `apps/web/lib/devices/sessions.ts`; `apps/web/app/api/mcp/route.ts`;
  `packages/user-app/src/developers/keys.tsx`; `packages/console/src/views/keys.tsx`.

**One list on the API page, 15 December 2026.** The admin's Keys page is gone. The keys people made are on
the API page, above how to use one. With a role the list is the team's, with whose each is, and a customer's
keys are on that customer's page; without one it is
the person's own. The engine's keys moved to System, since nobody calls the instance with them
(`packages/user-app/src/developers/api-screen.tsx`, `packages/console/src/views/engine-keys.tsx`).
