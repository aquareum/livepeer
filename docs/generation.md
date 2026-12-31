# Making pictures, video and the library real

29 November 2026. A plan for approval. Nothing here is built.

The chat's words come from the network and are paid for. Everything the agent or the studio makes is
still a mock generation, and the library is sample data plus real uploads. The engine we pin (`4b900e4`
on `releases/m4`) now has async jobs, so this plan moves generation and the library onto them.

Section 2 lists the decisions that are the project owner's. Each has a recommendation. The rest of the
plan assumes the recommendations.

## 1. What is true today

### 1.1 The engine at the pin

Read from `docs/contracts/engine.md`, `payments.md`, `events.md` and `RELIABILITY.md` at `4b900e4`.

| | What the engine does |
| --- | --- |
| Start | `POST /v1/jobs` with `"mode": "async"` answers 202 with the job, `queued`. Nothing is paid yet. A repeat with the same `operation_ref` answers with the same job |
| Follow | `GET /v1/jobs/{id}`. States are `queued`, `running`, `succeeded`, `failed` and `uncertain`. Polling is the only way to learn a job ended. The engine asks for one read a second (`Retry-After: 1`). There is no percentage |
| Events | `GET /v1/events` still answers 501. The feed is a later ticket (ISS-46) |
| Result | `GET /v1/jobs/{id}/result` answers with the runner's answer, once the job has succeeded. Only the actor the job belongs to can read it. A tenant admin and an auditor get 404 |
| How long | A stored result is kept 7 days by default (`LPB_RETENTION_RESULTS_DAYS`), then answers 410 |
| How large | A result over 16 MiB is not stored (`LPB_ASYNC_RESULT_MAX_BYTES`). The job ends `failed`, `result_not_stored`, and the runner was paid |
| Waiting | A job waits up to an hour for a worker or a runner (`LPB_ASYNC_QUEUE_TTL_S`), then ends `failed`, `no_capacity`, unpaid. At most 1,000 jobs wait at once |
| Cancel | `POST /v1/jobs/{id}/cancel` works only while the job is `queued`. A cancelled job cost nothing. A running job can't be stopped |
| Cost | `GET /v1/jobs/{id}/cost` gives `fees` (what the allocation lost) and `billable` (the part that delivered). It is `pending` until the payment provider's usage arrives |
| Refunds | None. The engine classifies a charge and says the application decides what to bill |
| Inputs | A URL in a payload is passed to the runner unchanged and the runner fetches it. The engine hosts no media |

A runner's answer is JSON, in one of two shapes. The runner standard's `openai.images.v1` profile answers
with the picture inline as base64. Its `fal.*` profiles, which cover every video model in the registry,
answer with a URL to a file the model provider hosts, and that URL expires on the provider's schedule.
Either way the engine's stored result is a short-lived copy of an answer, not a library.

### 1.2 The network

Read from a local engine's public `GET /v1/offerings` on 29 November 2026 (28 offerings, engine
`v0.3.0rc1`). Read-only, no job was run.

| Capability | On the network | Wholesale price |
| --- | --- | --- |
| `text-to-image` | Yes, one runner | $0.02 a job |
| `image-edit` | Yes, one runner | $0.02 a job |
| `music` | Yes, one runner | $0.02 a job |
| `media/ffmpeg-*` (extract a frame, trim, merge, images to video) | Yes | $0.000001 a job |
| `text-to-video`, `image-to-video`, `video-to-video` | **No** | |
| A video understanding capability | **No** | |

So pictures can be real now. Video can't until an orchestrator offers it (Q4 in
`docs/engine-requests.md`). The Railway instance's engine has its own discovery list. Slice 2 starts by
reading what it sees, and the runner's description, before anything is built against it.

### 1.3 The app

- `createGeneration` and `getGeneration` are mocks that keep a job in one process's memory and invent its
  progress from a clock.
- There is no `listGenerations`. A studio or phone that restarts mid-render finds its job only if it kept
  the id.
- `quoteCredits` is an invented price list. Nothing checks the balance before a job starts.
- The library (`listMedia`, `deleteMedia`) is sample items merged with real uploads from `media_files`.
- The agent's `image`, `video` and `film` choices each start a mock generation.
- `analyseVideo` is a mock.
- Uploads are real. Files are in object storage and records in Postgres (`docs/media-storage.md`), and
  the instance keeps each person's sealed builder key in `builder_keys`.

## 2. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| G1 | Who keeps the library? `docs/database.md` (D8) said jobs and the library belong to the engine and should not go in our database. The engine keeps a result for 7 days and hosts no media, so that no longer holds for the library. | The instance keeps it. A generated file goes in the instance's bucket and its record in Postgres, beside uploads. The job stays the engine's. The instance stores which job made which file, and no amounts of money. |
| G2 | What ships first? | Pictures (`text-to-image`), from the studio and then from the agent. Then `image-edit`, which needs input files. Video is built when the network offers it, on the same path. |
| G3 | What does a live instance show for things still mocked after this (video understanding, and video and film while the network has none)? Today a live instance answers them with sample results. | Off on a live instance, with a plain line that the network doesn't offer it yet. Sample results stay in `MOCK_ONLY`. Video is already hidden when no runner offers it. |
| G4 | The engine reports no percentage. What does a tile show while it waits? | No invented percentage. "Waiting" or "Making it", the time so far, and "usually about N seconds" from the instance's own recent jobs of that capability. `Generation.progress` becomes `number \| null`. |
| G5 | What price is quoted? A person's balance is their allocation, and the engine debits it at wholesale. The config's markup (1.3 by default) is not applied by anyone today, so a marked-up quote would not match what leaves the balance. | Quote what will leave the balance. While Clearinghouse Batteries is the provider that is wholesale turned into credits. The markup applies when a provider that charges retail is connected (Q6). A picture is then 2 credits at today's price. |
| G6 | What happens when a person can't afford a job? | The instance refuses before it submits, with `insufficient_credits` and the price. No hold is placed on the balance, since that would be a second ledger. The engine stays the real gate. A job whose allocation is spent ends unpaid. |
| G7 | A job can fail after the runner was paid, and the engine has already debited the person. Who absorbs that? | The instance gives it back. When a generation's cost is final and it delivered nothing, the instance tops the person's allocation up by the fee, once, with the admin token, out of the instance's grant. A limit per account per day guards against abuse. A job that ended `uncertain` is not given back automatically. It shows in the console for the operator to decide. |
| G8 | How long is a generated file kept, and is there a limit? | Until the person deletes it or their account. No storage limit per account in this work. The console's System page shows how much is stored. |
| G9 | How many jobs may one account have in flight? The engine's queue is shared by everyone on it. | Four. A fifth is refused with `too_many_in_progress`. An operator setting, in the instance config. Built as a fixed four for a person. A shared key has a limit of its own in the config (`docs/api-keys.md`, section 13). |
| G10 | A result is readable only with the owner's own key. If a person closes the app, the result still has to be copied out before the engine drops it. | The instance collects it with the person's kept key (`builder_keys`), for jobs that person started and for nothing else. This is the first time a person's key is used while they are away, so it is the owner's call. The alternative is that an uncollected result is lost after 7 days. |
| G11 | Cancelling works only while a job waits. | A Cancel button while it waits. Once it is being made the button goes and the tile says it can't be stopped now. A cancelled job costs nothing. |
| G12 | May an operator cancel a waiting job from the console? | Yes, for an Owner and a Member, with the admin token. Operators never see what a job made. The engine refuses them the result, and the console links to no library file. |
| G13 | Paid testing. | Ask before the first paid job, as the standing rule says. The proposal is up to 50 pictures ($1.00 wholesale) across slices 2 and 3 on the Railway instance, from the owner's own account. No paid job runs in CI or in a pull request preview. |
| G14 | "Ask before spending credits in chat" is saved in Settings and nothing acts on it. Once the agent spends real credits, does it wait for a yes? | Not for a picture, which costs 2 credits. The agent's reply states the price. It waits for a yes before video, as the setting's own words say, and that step is built with video (section 17, slice 3). |

## 3. Which functions change

| Function | Today | After | Engine routes | Token |
| --- | --- | --- | --- | --- |
| `quoteGeneration` (new name for `quoteCredits`, behind `quote_generation`) | Invented prices | Live. The offering's rate, turned into credits (section 7) | `GET /v1/offerings` | none |
| `createGeneration` | Mock | Live for capabilities whose wire profile the app knows. Checks inputs, the limit of G9 and the balance, then submits | `POST /v1/jobs`, `mode: "async"` | the person's builder key |
| `getGeneration` | Mock | Live. Reads the instance's record, asks the engine when the job is still open, and collects the result when it has succeeded | `GET /v1/jobs/{id}`, `GET /v1/jobs/{id}/result`, `GET /v1/jobs/{id}/cost` | builder key |
| `listGenerations` (new) | | The account's generations, newest first, with a filter for those still open | none, the instance's record | builder key |
| `cancelGeneration` (new) | | Cancels a waiting job | `POST /v1/jobs/{id}/cancel` | builder key |
| `listMedia`, `deleteMedia` | Sample items plus uploads | Live. Uploads and collected generations, from `media_files` | none | session |
| `requestUpload`, `completeUpload`, `getMediaUrl` | Marked mock because the library was | Live, unchanged in behaviour | none | session |
| `createConversation`, `sendMessage` | Live words, mock generations | The `image` choice calls the live `createGeneration`. `video` and `film` follow when video does | as `createGeneration` | builder key |
| `analyseVideo` | Mock | Unchanged, and off on a live instance (G3) | | |
| `runCapability` | Mock | Out of scope | | |
| Operator `listJobs` | Live | Unchanged. Async jobs appear with their `queued` state | `GET /v1/jobs` | reader |
| Operator `getEngineHealth` | Live | Also reads `queued_jobs` and `oldest_queued_s` | `GET /readyz` | none |
| Operator `cancelJob` (new) | | Cancels a waiting job (G12) | `POST /v1/jobs/{id}/cancel` | admin |
| Operator `retryJob` | Removed | The engine has no retry route, so the button did nothing (decision 308) |  | |

In `MOCK_ONLY` every one of these answers from the mock, in the same shapes, kept in memory. Nothing
made up goes into the database, as with conversations.

## 4. The instance's record of a generation

A new table, `generations`, behind a `GenerationStore` interface in the API client (Postgres in the
app, memory in `MOCK_ONLY` and in the package's tests).

| Column | What it holds |
| --- | --- |
| `id` | The generation's id. Also the job's `operation_ref`, so a retried submit can never start a second job |
| `user_id`, `workspace_id` | Whose it is, as opaque ids. The same pair `media_files` uses |
| `job_id` | The engine's job |
| `request` | The `GenerationRequest` as asked, so a tile can show it and "make another" can reuse it |
| `inputs` | The described inputs, as `Generation.inputs` has them today |
| `state` | `queued`, `running`, `succeeded`, `failed` |
| `failure_code` | Why it failed, from the list in section 8 |
| `media_id` | The library item, once collected |
| `result_expires_at` | When the engine drops its copy |
| `checked_at`, `collecting_until` | When the engine was last asked, and a short lease so two requests never collect the same result twice |
| `given_back_at` | When a failed job's fee was given back (G7). Makes the give-back happen once |
| `created_at`, `ended_at` | Times |

It holds the prompt, which is the person's content. So does the conversations table. It holds no price
and no balance. What a job cost is always read from the engine.

`media_files` gains `source` (`upload` or `generation`), `generation_id`, `prompt` and `app`, and `kind`
gains `audio` when music is built. A generated file's key is `generated/{media id}`.

### Shape changes to `Generation`

- `progress` is `number | null` (G4).
- `failure` is `{ code, message } | null`. A cancelled job is `failed` with code `cancelled`, as the
  engine has it.
- `media_id` is the library item once there is one.
- `credits_charged` is the quote until the engine's cost is final, and `credits_final` says which.
- `artwork` stays for the mock and for a tile with no still yet.

The real response wins over the mock, so the mock and its tests change to these shapes.

## 5. Starting a job

1. Check the capability is offered and its inputs are allowed and in the caller's library (as today).
   The engine doesn't check at submit that an app exists, so a wrong name would wait the queue's hour.
   The instance therefore refuses any app that is not in the current offerings before it submits.
2. Find the runner's wire profile. The offering doesn't carry it (R1), so the server reads the runner's
   description with the reader token, as it already does for model names (`describeApps`).
3. Look the profile up in a small table in the API client, `generation/profiles.ts`. Each entry knows
   how to build the payload from a `GenerationRequest` and how to read the answer. The first entry is
   whichever profile the network's `text-to-image` runner declares (`openai.images.v1` on 17 November).
   A capability whose profile has no entry is not offered in the studio. Nothing is sent on a guess.
4. Refuse if the account has four jobs open (G9) or can't afford the quote (G6).
5. Write the `generations` row, then submit with `operation_ref` set to the row's id. If the submit's
   answer is lost, the next read submits again and the engine answers with the same job.
6. Answer with the generation, `queued`.

Sizes are asked for so that an answer stays well under the engine's 16 MiB limit. A 1024-pixel PNG is
about 3 MiB as base64. The profile entry sets the largest size it will ask for.

`max_attempts` is 2 for pictures, as chat uses. `timeout_s` is set per kind (120 seconds for a picture,
to be checked against real jobs in slice 2).

### Input files

`image-edit` and every video-from-something capability need a file the runner can fetch. The instance
hands the job a signed GET address from its own storage, in the field the profile names. The address is
valid for the queue's hour plus the job's timeout. Two things are unsettled and go to Mike (Q32, Q33).
On an instance whose storage is reached through the app (`S3_PUBLIC_ENDPOINT=app`, which is the Compose
bundle and Railway), that address is on the instance, so the instance must be reachable from the
network. A development machine is not, and refuses such a job with `not_available` before
submitting.

**Built for session models (27 December 2026).** Two are given a picture: FLUX Kontext changes one, and Grok Imagine
Lite starts a video from one. The owner ran one paid job of each on the live instance on 26 December 2026, New York
time, and said both worked. What each takes is `takes` in `SESSION_APPS`,
which narrows the capability's inputs, so Create shows no last frame or references for them. The address is signed
for as long as the session may last (16 minutes) and kept on the generation (`handed`), because a session is sent
the same body on every ask and a second body is refused with 409. It is taken off when the generation ends. A path
on the instance, such as a built-in character's portrait, is made whole, and an https link is passed on as it is.

## 6. Following a job, and collecting what it made

**Clients poll the instance, as they do now.** `get_generation` with the backoff the phones already use
(700 ms, then 1.5 s, 3 s, 5 s) and `ETag`, so an unchanged read costs nothing. This needs no change on
web, iOS or Android beyond the new shapes.

**The instance asks the engine in two places.**

- On a read. `getGeneration` answers from its row. If the job is open and the engine was last asked
  more than a second ago, it asks again and updates the row.
- On the round that already runs every minute (the server's timer, or `/api/cron/alerts` on a host with
  none). It looks at open generations nobody has read lately, so a job is followed and collected with
  the app closed. It uses the person's kept key (G10).

Neither needs a process that stays up, so the same code works on a serverless host.

**Server-sent events wait for the engine's feed**, as `docs/mobile/plan.md` section 6 already says.
Until then the instance would only be polling on the client's behalf.

**Collecting.** When the engine says `succeeded`:

1. Take the row's lease, so one request collects.
2. Read the result with the owner's key and hand it to the profile entry.
3. For an inline answer, decode it and send the bytes to storage. For a provider's URL, fetch it and
   stream it to storage. That fetch is the one place the instance follows an address a runner chose, so
   it is guarded. Only `https`, only public addresses (checked after the name resolves, and again on a
   redirect), a size limit per kind, and the media type must match the kind.
4. Write the `media_files` row, then mark the generation `succeeded` with its `media_id`.

Until step 4 the client sees `running`. If storage is down, the lease lapses and the next read or round
tries again, up to `result_expires_at`. After that the generation fails with `result_lost`.

A video's still for its tile can come from `media/ffmpeg-extract-frame` on the network, which costs a
ten-thousandth of a cent. That belongs to the video slice.

### The library

`listMedia` reads `media_files`. A generated item's title is the start of its prompt. Its description and
tags are empty, because nothing on the network can look at a picture yet, and search matches the title
and the prompt. In a workspace `made_by` names the member. Deleting an item deletes its file and row.
Deleting an account deletes the person's own items. The sample library stays in `MOCK_ONLY` only.

Settings ▸ Privacy says who can see a job. It gains a line saying what is made is kept in the
instance's storage until deleted.

## 7. Price and allowance

- **A fixed-price offering** (`unit: fixed`, which is every picture and music runner today) is quoted
  exactly, from the offering's higher rate.
- **A per-second offering** is quoted as "about", from the median of the instance's own recent jobs of
  that capability, or "at most" from the job's timeout when there are none. `Quote` gains
  `approximate`.
- `Quote` also gains `affordable`, so a client can say so before the person presses the button.
- The check before submitting is the quote against `getCreditBalance`. Two jobs started at the same
  moment can both pass it. The engine then refuses whichever the allocation can't pay, unpaid.
- When the job has ended and its cost is no longer `pending`, `credits_charged` becomes the engine's
  `fees` turned into credits.
- "Ask before spending credits in chat" is a saved setting that nothing reads today. Its own words say
  the agent waits before it generates video. G14 decides what it means for pictures.

`getCreditBalance` is listed as a mock in `docs/data-sources.md` but goes through the provider, which is
Batteries on the Railway instance. Slice 2 checks that the balance a person sees there falls by the fee
after a picture, and corrects the table.

## 8. Failures, cancelling and giving back

| The engine says | The person sees | `failure.code` | Charged | Given back (G7) |
| --- | --- | --- | --- | --- |
| Refused at submit, queue full (503) | "Busy right now. Try again in a moment." Nothing was started | none, an error answer | No | |
| `failed`, `abandoned`, `cancelled` | "Cancelled" | `cancelled` | No | |
| `failed`, `no_capacity` after the queue's hour | "Nobody could take this in time" with Try again | `no_capacity` | No | |
| `failed`, `no_offering` | "This isn't available right now" | `not_available` | No | |
| `failed`, `not_provisioned` or `payment` | "Out of credits" with a way to add some, or "Your account is paused" | `insufficient_credits`, `account_paused` | No | |
| `failed`, runner error, nothing paid | "It didn't work" with Try again | `failed` | No | |
| `failed`, runner error or timeout, paid | The same | `failed` | Yes | Yes |
| `failed`, `result_not_stored` | "The result was too large to keep" | `result_too_large` | Yes | Yes |
| `succeeded`, then not collected in time | "The result was lost" | `result_lost` | Yes | Yes |
| `uncertain` | "We couldn't confirm what happened. You may have been charged.", then "2 credits were charged." once the engine has settled the cost | `outcome_unknown` | Maybe | No, the operator decides |

Try again makes a new generation with a new id. It never reuses a paid job's reference.

**Cancelling** is section 2's G11. `cancelGeneration` on a job that has started answers 409
`already_started` with the generation, and the client refreshes the tile.

**Giving back** runs on the minute round. It looks for generations that failed, whose engine cost is
final, whose `billable` is zero and `fees` are not, and that have no `given_back_at`. It tops the
allocation up by `fees` through the provider interface (`budgets.topUpAllocation`) and writes the time
in the same step. The amount comes from the engine each time and is never stored. The console's job
page shows that it happened.

## 9. The agent

- The `image` choice calls the live `createGeneration` with `text-to-image`. The agent's message is done
  once the job is started. The tile then follows the generation by its id, as a studio tile does, and a
  failure shows in the tile.
- The agent already offers `video` only when a video capability is on offer, so on today's network it
  doesn't. `film` needs video and is off with it. Assembling shots into a film with the network's ffmpeg
  tools is its own piece of work, after video.
- A cast character's portrait is an input file, so it follows section 5's input rules.
- The mock agent and its mock generations stay for `MOCK_ONLY`.

## 10. The console

- **Status and System.** Jobs waiting, and how long the oldest has waited, from `/readyz`. The engine's
  docs say to watch the age, so "The oldest job has waited N minutes" joins the list of what needs
  attention past ten minutes, and can be sent to an operator's phone as an alert like the others.
- **System** also shows generations waiting to be collected, how many were lost, and how much the
  library stores.
- **Jobs.** A waiting job shows as Waiting with its age. A job's page shows that it was async, how long
  it waited, whether its result is still held and until when, its cost class, and whether the fee was
  given back. A waiting job has Cancel (G12).
- **Phones.** `operator_list_jobs` takes `queued` as a status. Cancelling from a phone is not added.
- `retryJob` is gone from the console until the engine can retry a job (decision 308), and `uncertain` jobs are listed for a decision, with the fee.

## 11. The native apps

They only call `/api/v1`, so each change starts in `apps/web/lib/public-api/operations.ts`.

| Operation | Change |
| --- | --- |
| `create_generation` | Input unchanged. Output is the new `Generation`. New refusals `insufficient_credits`, `too_many_in_progress`, `inputs_unreachable`. Takes an `operation_ref` since 25 December 2026 (section 16) |
| `get_generation` | Output is the new `Generation` |
| `cancel_generation` (new) | `POST /generations/{id}/cancel` |
| `list_generations` (new) | `GET /generations`, with `open` to list only work in flight |
| `quote_generation` | Output gains `approximate` and `affordable` |
| `search_library`, `delete_media` | Unchanged |

Then `corepack pnpm mobile:generate`, iOS first and Android from the same spec. On both.

- A tile handles no percentage, Waiting, Cancel, each failure in section 8 and Try again.
- The studio and the chat ask `list_generations` for open work when the app opens or comes back to the
  foreground, so a render started before the app was closed is found again.
- The studio says when a draft can't be afforded, from the quote.
- Polling is unchanged.

`progress` becoming nullable breaks a build made before it. Neither app is released, so the change is
made cleanly, as `request_upload`'s was. The fixtures in `docs/mobile/fixtures/` are captured again
from a mock-only instance. Each changed screen is screenshotted in dark and light into
`docs/screenshots/mobile/`, and the decisions are logged in `docs/design-proposals.md`.

Telling a person their video is ready with a notification is not in this plan. It needs push tokens for
users' phones, which only operators' phones have today.

## 12. Tests

- **The profile table.** For each entry, the payload built from a request, and the answer read back,
  against the examples in the runner standard's registry.
- **The live functions against a fake engine** in the package's tests. Submit, a repeated submit, each
  state, each failure in section 8, cancel while waiting and after starting, a result that has expired.
- **The store.** One contract run against memory and Postgres (PGlite), including the collecting lease
  with two callers at once.
- **Collecting.** An inline answer and a URL answer into the memory storage driver. The URL guard
  against a private address, a redirect to one, a wrong type and a file over the limit.
- **Quote and balance.** Fixed and per-second offerings, the refusal when short, and the limit of four.
- **Giving back.** Once and only once, never for `uncertain`, and the daily limit.
- **Operations.** The new and changed ones, and that `MOCK_ONLY` answers the same shapes.
- **Main flows.** The studio and the chat making a picture, cancelling one and seeing one fail, on web
  (the existing flow tests) and in both apps' UI tests, all against `MOCK_ONLY`. The mock gets a
  documented way to produce each state.
- **A real engine.** Unpaid first. Start the pinned engine locally with no signer and check submit,
  read, cancel and the queue's time limit, as `docs/engine-m4.md` did for the reads. Then the paid
  checks of G13 on the Railway instance, by hand, after asking.

## 13. Slices

Each is a commit and a pull request, with screenshots of changed screens in dark, light and at mobile
width reviewed against `docs/design-brief.md`.

| # | Slice | Paid |
| --- | --- | --- |
| 1 | **Shapes and records, on the mock.** The `Generation` changes, `listGenerations`, `cancelGeneration`, the `GenerationStore` and its table, the operations, `mobile:generate`, and the web, iOS and Android screens for waiting, cancelling and failing. G3's switch for a live instance. `docs/data-sources.md` and `docs/ui-actions.md` | No |
| 2 | **Pictures from the studio, live.** Read the Railway engine's offerings and the picture runner's description. The profile table with its first entry, the live submit, read and collect, generated files in storage, the library from `media_files`, the quote and the balance check | Yes, after asking |
| 3 | **The agent, and jobs nobody is watching.** The agent's picture choice on the live path. The minute round follows and collects with the kept key, reads final cost and gives back | Yes, a few |
| 4 | **The console.** Queue health and its alert, the job page, Cancel, what is waiting to be collected, storage used. The phones' `queued` filter | No |
| 5 | **Input files.** Signed addresses for inputs, then `image-edit`, with the portrait of a cast character on the same path. Depends on Q32 and Q33 | Yes, a few |
| 6 | **Video, when the network has it.** The URL-shaped answer and its guarded fetch if slice 2 didn't need it, larger files, a still from the network's frame tool, then the agent's `video` and `film` choices. Music fits here or earlier if wanted | Yes |

Slices 1 to 4 make pictures real end to end. Slice 5 can swap with 4. Slice 6 is blocked by the network
and not by us.

## 14. For Mike

To add to `docs/engine-requests.md` in slice 1, where R2 is marked landed in part (async jobs, results
and cancel are in, sessions and events are not) and Q27 answered in part.

- Can a job report how far along it is, or will the events feed carry anything beyond start and finish?
- Could an instance read a result on its user's behalf with one credential of its own, so it need not
  use each person's key to collect a result (G10)?
- Will a video runner's answer always be a URL? A file of any length won't fit in a 16 MiB result. Is
  the standard's storage grant, where a runner writes straight to the caller's bucket, coming to the
  engine?
- Could the engine say how long a job may wait and how long a result is kept, so the interface can say
  so without the operator repeating the settings to the app?
- For a per-second offering, is there any way to ask what a job is likely to cost before it runs?
- When is the events feed (ISS-46) expected?
- Q32 and Q33 as they stand, which slice 5 needs.

The Railway instance runs its own engine, so the queue's hour, the 7 days and the 16 MiB limit are ours
to set there. This plan leaves them at the defaults.

## 15. What this does not do

- Live sessions, character calls and anything else on `POST /v1/sessions`.
- Server-sent events and notifications to users' phones.
- Video understanding, descriptions and tags, and search by what is in a picture.
- A usage page by API key. Keys are real since `docs/api-keys.md`: a generation started with one is the
  person's own, and its row keeps the key's id (`api_key_id`).
- A storage limit, a retail price list, or any record of money in the instance's database.
- Thumbnails. A tile loads the picture itself through `/api/media/{id}`.

## 16. Built so far

**Slice 1, shapes on the mock (29 November 2026).**

- `Generation` has `progress` as a number or null, `typical_seconds`, `failure`, `media_id` and
  `credits_final`. The mock reports no percentage, so a mock-only instance shows what a real one will.
- `listGenerations`, `cancelGeneration` and `quoteGeneration` are in the API client, with the operations
  `list_generations`, `cancel_generation` and a fuller `quote_generation`. `createGeneration` refuses a fifth
  job in flight and a job the balance doesn't cover.
- The web studio and chat show Waiting, Making it, Cancel, each failure and Try again. A studio opened
  again finds work in flight.
- G3 is in. On an instance on the network, a capability no runner offers is refused before anything is
  queued, a question about a video is refused, and the agent says in words what it can't do there.
- The mock takes a real job's paths from the prompt. `#wait` holds a job in the queue for 45 seconds and
  `#fail` ends it failed.
- **Departures from the plan.**
  - The `generations` table and the `GenerationStore` move to slice 2. The mock keeps its jobs in memory, as
    `docs/database.md` requires of mock data, so in slice 1 nothing would have called the store.
  - `typical_seconds` is a field the plan did not name. G4's "usually about N seconds" needs it.
  - The web studio still prices a draft in the browser from the mock's list. It asks the instance when
    prices come from offerings, in slice 2.
  - The agent's choices gained two facts beside picture and video. One says whether a shot can start from
    a picture, and one whether a video can be watched.
- iOS and Android have the same states, Cancel, Try again and open work, and show a refusal in the instance's
  own words. Both now clear the studio's results at sign-out, which neither did.
- A conversation kept on a phone by a build made before this no longer opens from the phone, because
  the saved generation lacks the new fields. Neither app is released.
- Not tried in either running app: cancelling a job a runner has just taken. Unit tests cover what each
  app does with the answer on Android, and the server's answer on both.
- The questions for Mike are Q39 to Q44 in `docs/engine-requests.md`.

**Slice 2, pictures from the studio (30 November 2026).**

- `createGeneration`, `getGeneration`, `listGenerations`, `cancelGeneration`, `quoteGeneration`, the
  library and a person's own balance are live on an instance that has an engine and isn't mock-only. The
  service is `packages/api-client/src/generation`, and the record is the `generations` table.
- One wire profile is spoken, `openai.images.v1`. An app whose runners declare anything else, or don't
  agree with each other, is left out of the studio and refused. The engine picks the runner, so a request
  built for one would fail on another after payment.
- What a job makes is checked to be a PNG, written to storage under `generated/`, and joins the library
  in `media_files`. Someone with no key of their own makes nothing and is shown no sample library.
- The web studio asks the instance for the price. Tiles show the picture, and Download now downloads it.
- **Departures from the plan.**
  - `submission` is kept on the record, so a submit whose answer was lost is sent again word for word. The
    engine compares the whole request, not only its reference.
  - Refusals gained `account_paused`, `busy` and `not_yours` (cancelling another member's job).
  - In a workspace only the person who started a job can have it followed, because only their key reads
    it. Others see what was last recorded.
  - A list shows the quote. What a job really cost is read when one generation is read.
  - The URL-shaped answer and its guarded fetch are not built. Nothing needs them until slice 6.
- **Checked unpaid.** The engine at the pin was run over its own test fakes, with no signer, no wallet and
  no network. The API client, and then the whole web app, ran against it over HTTP. Queueing, a lost
  submit, following, collecting, cancelling, an uncertain end, the limit of four, the price and the
  balance all behaved as above.
- **The phones.** Both apps ran against that same instance. The price, waiting, the picture in its tile, the
  library, cancelling, and finding work again after the app was closed all worked with no app code changed.
  The run found that a job which had finished but not been read still took one of the four places. A full
  list is now asked about before a fifth is refused.
- **The first paid picture, 30 November.** One job on Railway, approved by the owner. The studio read the
  runner's description, quoted 2 credits and submitted it. The one `text-to-image` runner answered 502 after 19
  seconds with payment sent, so the job ended `uncertain` and no picture came of it. It cost $0.0200207. The
  price an offering carries is what the runner registered in dollars, and the fee is paid in ether, so the
  two differ slightly. What a job took is therefore said to the nearest credit, and at least one, where the
  quote still rounds up. (Since 26 December 2026 it is rounded up as the quote is, once read to a tenth of a cent, so a
  $0.024 picture quoted at 3 credits is charged as 3 and not 2.) The console's costs and overview left unconfirmed fees out and now count them.
- **Not checked.** No real runner's answer has been read, and nothing has been written to Railway's bucket.
- Deleting a picture deletes its generation record, and with it the prompt. A generation that failed has no
  library item to delete, so its record stays until the account is deleted. Slice 3's round should remove
  those after 30 days.

**A second paid picture, 1 December 2026.** Approved by the owner, after the runner listed itself free. The same
runner answered 502 again, 10.4 seconds in and after payment, at 1024x1024. It took 2 credits. Not retried. The
fault looks to be the runner's, and its operator has been written a report to send.

**Slice 3, the agent and jobs nobody is watching (1 December 2026).**

- The minute round follows every open job nobody has asked about for 30 seconds and copies what it made, with
  the key kept for the person who started it (G10). It runs beside the operator's checks, so neither holds up the
  other, and starts nothing new after 30 seconds. `packages/api-client/src/generation/round.ts` holds it.
- What a failure cost is given back once. The round reads the job's cost with the reader token. When it is final it
  tops up the person's allocation by the fee, with the admin token and a reference named for the generation, so a
  repeat adds nothing. The tile then says "What it cost was given back." An `uncertain` job is never given back.
- A cost that isn't final is looked at again after two minutes, and a give-back that failed after an hour.
- Failures, and the words they were asked for in, are removed 30 days after they ended.
- The agent's picture is a real job. Its turn ends when the job has started and says the price, and the tile follows
  the job by its id. A refusal is said in words.
- On an instance on the network the agent no longer offers video, or makes anything up for a caller with no key.
- **Departures from the plan.**
  - The daily limit in G7 had no number. It is 10 fees a person. Past it the operator decides.
    A shared key has a limit of its own in the config (`docs/api-keys.md`, section 13).
  - A result that was delivered and then lost is given back though the engine calls it billable, since the
    table in section 8 says so and the person got nothing.
  - The table gained `settle_at` beside `given_back_at`: when a failure's cost is next looked at.
  - A fee is given back to the person who started the job. In a workspace it is their key that paid.
  - A job nobody could ask about for 8 days, such as one whose person's key is gone, ends as `outcome_unknown`.
- **Checked unpaid.** The whole web app ran against a stand-in engine over HTTP, with nothing real behind it. A
  picture asked for in chat was collected by the round with no page open, and one that failed after payment was
  given back. The top-up was not sent to a real engine. The run found that a failed tile kept on the device still
  said it was charged after the fee was given back. The web and both phones now ask about failed tiles once as a
  conversation opens, and keep their copy if the instance no longer has it. Android's unit tests pass. The iOS app
  compiles without its Metal shader, since this machine lacks the Metal toolchain, and was not run.
- **Not checked.** A real runner's answer, the round on Railway, and a give-back on a real engine.
- A server that stops between starting a picture and writing the turn leaves a turn that says it made nothing.
  The picture still goes to the library.
- Not done here: the console showing what was given back, which is slice 4.

**Slice 4, the console (1 December 2026).**

- Jobs waiting, and how long the oldest has, are on Overview and System, and on Status and System on both phones.
  Past ten minutes "The oldest job has waited N minutes" is in what needs attention (`operator_status`), and
  `jobs_waiting` is a fourth alert an operator can choose. A phone that already has alerts on doesn't get it until
  it is switched on there.
- System counts what is waiting to be collected, what was lost in 30 days, and what every library holds.
- A waiting job reads Waiting with its age. An open row says how it was run, how long it waited and ran, whether its
  result is held and until when, its cost and class, and whether the fee was given back. Uncertain jobs have their
  own filter with the fee, and a link to the account to top up.
- `cancelJob` cancels a waiting job with the admin token, for an Owner or a Member.
- For the console the `generations` table gives a state, a failure code and times, for one job or as counts.
  `GenerationStore.outcomeOf` and `tally` select no other column. Of a job's answer the console keeps only whether
  it is held and until when.
- Phones gained a Waiting filter on Jobs, the wait on a job's page, and the new alert's switch. The instance already
  took `queued` as a status. Nothing can be cancelled from a phone.
- **Departures from the plan.**
  - A cancelled job no longer counts as a failure, on Overview, on Status or in the failing-jobs alert. Otherwise an
    operator cancelling five jobs would be alerted that jobs are failing.
  - "Took" is now "Ran" and leaves out the wait, on the web and on both phones.
  - The console has an error page of its own, and Jobs and System a loading page. They had none.
  - A cost is read when a row opens, one job at a time, since the engine has no list of costs (R4).
  - There is no way to mark an uncertain job as decided, so its filter keeps it until it leaves the engine's newest 500.
- **Checked.** The web console ran against a mock-only instance in dark, light and at mobile width, and against a
  stand-in engine over HTTP, with nothing real behind it. There a job was cancelled, another was taken by a runner
  between the question and the answer, the oldest had waited 23 minutes, and the engine was stopped. Reads used the
  reader token and the cancel the admin token. A viewer saw no Cancel, a member did, and a member made a viewer with
  the sheet open was refused by the server. Both phones were built and run against the mock-only instance as a
  viewer, in dark and light. Android's unit tests and iOS's 88 pass.
- **Checked on the engine's own code, unpaid.** The engine at the pin was then run over its own test fakes, with no
  signer, no wallet and no network, and the whole web app against it. The queue and its age, a job 23 minutes old in
  what needs attention, an operator's cancel, losing the race to a worker, each cost class, a result held,
  one too large and one lost, and the uncertain filter with its fee all read as above. The reader token was refused a
  cancel (403) and the admin token a result (404). Two fees were given back to the cent, also slice 3's first run on the engine's
  code, and the uncertain one was not. It found one fault, now fixed. On the Waiting filter, a job a worker had just
  taken left the list along with the line saying it wasn't cancelled. What came of a cancel is now said above the list.
- **Not checked.** The Railway instance, and a real runner or payment. Results waiting to be collected were seen only
  as mock data; the stores behind them are tested on Postgres and in memory. The new alert arriving on a phone, and its line on a phone's Status, are covered by tests and were not
  seen. Android's Alerts page shows no switches without a Firebase project, so the new one was seen on iOS only. The
  phones' existing UI tests were not run here. An owner's and a member's phones were not tried, but nothing new
  there depends on the role.
- **Left as it was.** A failed job carries the first 4,096 characters of the runner's error answer (`failure.body`).
  Phones show it, and the web sends it to the page without showing it. A runner that repeats the prompt in its
  error would show it to an operator, against G12. That was so before this slice and is for the owner to decide.

**Safe retries (25 December 2026).**

- `create_generation` takes an optional `operation_ref`, 1 to 200 printable characters, as adding money does. The
  same account sending the same reference and request again gets the generation it started, as it is now. Nothing
  new is started or charged, also when two arrive at once and when the first took the last of the balance.
- **There is no new column.** The generation's id is already its primary key and the engine's `operation_ref`. With a
  reference, the id is made from the account and the reference (`generation/reference.ts`) and not at random, so the
  database and the engine each refuse a second one. Two accounts can use the same reference.
- A different request under a used reference is 409 `operation_ref_conflict`. Fields left out and their defaults
  are the same request.
- A request that was refused started nothing, so its reference can be used again. One that started and then failed
  keeps its reference: trying again is a new generation and needs a new one.
- Deleting what was made removes the record, and the engine still knows the reference. Sent again it is refused with
  the same code: the result isn't copied back, and its cost isn't looked at to be given back.
- A record is now removed after a refusal only while the engine has no job for it (`GenerationStore.discard`), so a
  slow refusal can't remove one that a second request got started.
- The apps and the web studio send no reference yet. Their Generate starts another each time, as before.

## 17. The control center's models, which run in sessions

Paid tests are in R12 of `docs/engine-requests.md`.

The control center lists its apps as `persistent`: a runner is reserved and paid for once, and asked for as
long as the session lasts. Since engine v0.5.0 the engine holds the session. `POST /v1/sessions` opens and pays
for it, `/v1/sessions/{id}/app/…` passes a request on to the runner, and `POST /v1/sessions/{id}/close` ends
it. An ordinary job for one of these apps is never run: it waits in the engine's queue, unpaid.

### How a generation runs in one (25 December 2026)

1. `createGeneration` opens a session with the generation's id as `operation_ref`, so a repeat is the same
   session. The session's id is its job's, which is what the generation keeps and what its cost is read by.
2. The model is asked at once, since the engine ends a session nobody has used within 10 seconds. Every ask
   is a heartbeat, then the same `POST /generate`, which answers with where the model has got to. All carry one
   `App-Job-Id`, made from the generation's id.
3. The server asks every second until the session ends, for up to 15 minutes (`SESSION_FOR_S`). Reads and
   the generation round do the same, and only one caller at a time copies the result.
4. The file is copied into the library, the generation is recorded as made, and then the session is closed.

A session that never opened is a generation that failed, with the engine's reason and nothing charged. One that
ended with nothing made is given back: the engine calls its job delivered once the session was open, so
`round.ts` doesn't go by that. A session can't be cancelled, because it is paid for as it opens. The engine
allows a person two sessions at once by default. The bundle sets `LPB_MAX_SESSIONS_PER_ACTOR` to 4, the
app's own limit, and one past the engine's limit is refused as busy with nothing started. `runCapability`
refuses these models, since one request can't open and ask one.

**Checked** against engine v0.5.0 with a stand-in orchestrator and hosted app on one machine: a picture made and
its session closed, a request the app refused, one that took 45 seconds, one past the limit, a file whose
host was down twice, a session that couldn't be paid for, and the same reference again. The stand-in took no
payment, so a **paid** session through this path is **not checked** yet.

The rest of this section is how it was first built, on 3 December 2026, when the instance called a session's
own address itself. What each call to a runner answers, below, still holds.

### What a session takes

Read from two paid sessions on 3 December 2026 (`storyboard/fal-flux-schnell` and
`storyboard/fal-grok-imagine-lite-t2v`).

| Call | Answer |
| --- | --- |
| `GET {app_url}/status` | `{"state": …}`. `reserved` before a request, then `submitting`, `running`, `completed`. With `result_url` once completed |
| `POST {app_url}/generate` with `{"model_id": …, …the model's own input}` | 202 with the state. A `model_id` that isn't the app's gets 400 and leaves the session as it was. The same body again answers with the current state. A different body gets 409 |
| `GET {app_url}/result` | 202 until it is made, then `{"url": …, "model_id": …}`. The file is on the model host's CDN |
| `POST {control_url}/stop` | Closes the session. Every call after it is 404 |

No call needs a token: the orchestrator adds the session's own when it passes a call on. The model's input is
fal's, as its published schema for that model has it, and it is passed through. One session makes one result.
What a generation that failed is called is not known, so any other state is read as a failure.

### How it is built

- **One wire profile** in `generation/session.ts`, beside `openai.images.v1`. Its job opens the session. When the
  engine says that job succeeded, the follower sends the request, asks how it is going on each read, and
  copies the file into the library when it is made. Nothing new is stored: the session's addresses are in the
  engine's stored result, and sending the same request again is safe.
- **One line per model.** `SESSION_APPS` in `@livepeer/config` says what each app does (`text-to-image`,
  `text-to-video`). `SESSION_MODELS` in the API client gives its `model_id` and how a request becomes its
  input. A model is added only once its id has been confirmed inside a paid session.
- **A picture, for two of them** (section 5). Every other one takes words only.
- **When the engine has sessions**, `session.ts` goes and the profile sends one job. When the runners publish
  metadata or a schema, the lines go too.

### What it costs to be wrong

- The engine records the session and its charge, and not the request that follows. A generation that fails
  after the session opened was paid for, and is given back as any other (G7).
- A session's time runs from when it opens, and is paid for. Until 8 December 2026 its model was asked only
  when someone read the generation, so a person who closed the page paid for nothing, and chat, which shows
  the tile only once the agent's turn is over, asked late. Luma Ray needs about 55 of a session's 70 seconds,
  and every Ray video started from chat ran out of time and was charged. Now the server moves a new session on
  by itself from the moment its job starts, asking about it every second for three minutes
  (`createLiveGenerations`, `background`), so the model is asked at once whoever started it and whether or
  not anyone is reading. Reads and the generation round carry on after that, as before.
- The instance's server calls an address a runner gave it. Only `https` addresses on a named host are called.

### Slices

1. The API client: the profile, the two confirmed models, tests.
2. The studio: these models in the picker for pictures and video.
3. The agent: pictures and video from chat.

### Built so far

**Slices 1 and 2 (3 December 2026).**

- `generation/session.ts` has the profile, the two models and the calls. `follow.ts` asks a session on each
  read once its job has succeeded, and gives up after 30 minutes. A made file is named by its first bytes
  (JPEG, PNG, WebP, MP4, WebM) and anything else is refused.
- `SESSION_APPS` places the two apps in the studio. Chat waits for slice 3. The studio's modes run them beside the single
  request apps, and the picker names each by its model ("FLUX schnell", "Grok Imagine Lite").
- The mock network lists both, so a mock-only instance shows the picker as a live one does.
- **Checked.** Tests for every call, refusal and lost answer, and for the follower end to end against a fake
  engine and session. The studio's picker for pictures and video was seen on a development instance reading
  the live network, in dark at phone width.
- **Run for real (3 December 2026, the Railway instance, the owner's account).** One picture with FLUX schnell
  and one 5 second video with Grok Imagine Lite, from the studio. Each was paid, made, copied into the library
  and shown as a finished tile, the picture in about 10 seconds and the video in under 40. Neither file could
  be shown: every stored file on that instance answered 404, because the app passed requests on to storage
  without the bucket in the host's name. That was so before this work and is fixed in `storageBehindApp`.
- **Not checked.** Light theme and desktop width, since the picker itself did not change. What a failed
  generation's session says.

**Slice 3, the agent (3 December 2026).**

- The agent picks the model. For a picture it uses the first session model that serves pictures, and
  otherwise `text-to-image` where a runner can be asked (the order was the other way round until the first
  real run, below). For a video it uses the first session model that serves
  video. The session models stay out of the chat composer's picker, since the person does not pick there.
- A video waits for a yes (G14). With "Ask before spending credits in chat" on, the agent prices the video,
  says "A 6-second video costs 2 credits. Shall I make it?" and keeps the request on the conversation. A plain
  yes starts that request without asking the language model. Any other answer drops it and is read as a new
  message. With the setting off the video starts at once and the reply states the price. A picture never
  waits.
- A balance that does not cover the video is said in place of the question, and nothing waits.
- One shot at a time. `film` is no longer offered to the model on the network (`RouteOptions.film`), and a
  model that chooses it anyway is answered in words. Before this a live `video` or `film` choice would have
  fallen through to the mock agent's samples. That could not happen while video was off, and cannot now.
- The length and shape of a video are the composer's settings, not words in the message.
- **Checked.** Tests against a fake engine for the picture, the question and the yes, an answer that is not a
  yes, the setting switched off, a balance too low, and a film refused.
- **Run for real (3 December 2026, the Railway instance, the owner's account).** A video asked for in chat was
  priced ("A 5-second video costs 2 credits. Shall I make it?"), started on "Yes, go ahead" with Grok Imagine
  Lite, and made in under a minute: a 1280 by 720 MP4 of 5 seconds, kept in the library. A picture asked for
  in the same conversation went to `text-to-image`, which the agent prefers while a runner offers it. That
  runner took over 10 seconds, the engine gave up on the call, and the turn ended "We couldn't confirm what
  happened" with 2 credits charged. So the session model was not tried for a picture from chat.
- **Found, and fixed the same day.** Nothing in the web app played a made video: the tile in chat, the library
  and its detail showed the coloured placeholder, because a library item carried a still and no address for
  its file. `Generation` and `MediaItem` now carry `video`, the instance's own address for a video it keeps
  (`/api/media/{id}`). A tile shows the video's opening frame, read from the start of the file, and plays it
  in place with the browser's controls. The library's detail plays it too, and a tile's download works for a
  video. Checked on a development instance with an uploaded clip, in dark at phone width. A finished tile in
  chat and the studio needs a real job, so it is checked on the hosted instance after the merge. The phone
  apps receive the address and do not play it yet.
- **Decided.** The agent tries a session model first for a picture and `text-to-image` after it. FLUX schnell
  costs 1 credit and answered each time it was asked. `text-to-image` costs 2 and timed out here.
- **Tried and not wired (4 December 2026).** Veo and Kling v3 turbo pro, for better video than Grok Imagine
  Lite. Veo cannot be paid for, and every session ends about 70 seconds after it is opened, before Kling has
  finished. Both are in R12 of `docs/engine-requests.md`. Until the control center changes one of those, the
  models usable here are the ones that cost under about $0.47 and finish within a minute.
- **Open.** A made file has to be copied inside those 70 seconds too. It is copied when someone reads the
  generation or the round with nobody watching runs, so a result nobody reads in time is paid for and lost.
  The follower also still waits 30 minutes for a session that can no longer answer after 70 seconds.
- **Two more video models (4 December 2026).** Grok Imagine (`storyboard/fal-grok-imagine-video-t2v`, listed
  $0.14) and Luma Ray 3.2 (`storyboard/fal-ray-32-t2v`, $0.30), each confirmed in one paid session with the
  same request: a 5 second 1280 by 720 MP4, Grok Imagine 37 seconds after its session opened and Ray 56.
  A session ends about 70 seconds after it opens (R12), so Ray has little room and is only ever asked for 5
  seconds. Grok Imagine was listed first, so it was the one the chat agent used; all three are in the
  studio's picker.
- **Luma Ray 3.2 first for video (4 December 2026).** The owner finds its video much the better, so it is
  now listed first and is what the chat agent uses, at twice Grok Imagine's price and with about 14 seconds
  to spare in its one measured session. A run that takes longer than the session lasts is charged and makes
  nothing. A video asked for in chat is 5 seconds whatever length was asked, since that is all Ray is sent.
- **Wan 2.2 first in the studio (8 December 2026).** Ray failed on 7 and 8 December with the network paid
  and nothing made, so two cheaper models were tried in one paid session each. Wan 2.2 5B
  (`storyboard/fal-wan-22-5b-t2v`, listed $0.15, `fal-ai/wan/v2.2-5b/text-to-video`) answered 19 seconds
  after it was asked, with a 3 second clip at its default 81 frames at 24 a second. MiniMax Hailuo h3
  (`storyboard/fal-minimax-h3-t2v`, $0.06, `minimax/h3/text-to-video`, 768p, 5 seconds) was still running
  when its session ended about 60 seconds after it was asked, and is not wired. Wan is sent 81 frames at 16 a
  second with one drawn between each pair, which plays for 5 seconds at 32; that setting has not yet been run
  in a paid session. The owner keeps Ray first for the agent and the Developers sample, and wants Wan first in
  the studio, so the studio lists session models in its own order (`studioRank`): Wan, then the agent's order.
- **Luma Ray first in the studio again (8 December 2026).** The owner wants Ray to be the first model in
  both chat and the studio, so the studio no longer keeps its own order. Its picker lists session models in
  the order of `SESSION_APPS`, the same order the agent uses: Luma Ray 3.2, Wan 2.2, Grok Imagine, Grok
  Imagine Lite. A new video draft starts on Ray.
- **Sold by size (25 December 2026).** The control center stopped listing the plain names, so every model in
  `SESSION_APPS` disappeared from the studio. It lists FLUX schnell and Grok Imagine Lite once for each size
  it sells (`storyboard/fal-flux-schnell--8mp`, `…-grok-imagine-lite-t2v--720p5s`), each at a fixed price
  that is the most a request in it may cost. A dearer request gets 413 after the session is paid for.
  `generation/sizes.ts` reads the sizes from the live offerings and lists each model once under its own name.
  It quotes, and sends the job to, the cheapest size whose length and resolution cover the request. A
  request no size covers, or whose size costs more than one payment can carry (about $0.46), is refused
  before anything starts, so 1080p is refused for now. Luma Ray 3.2, Wan 2.2 5B and the full Grok Imagine
  text-to-video models are not listed under any name. They stay in `SESSION_APPS` and show again if they return.
- **Through the engine (25 December 2026).** Engine v0.5.0 stopped running ordinary jobs on these runners, so
  the first picture after the upgrade never started. Sessions now go through the engine, as the top of this
  section says, and the instance no longer sees a runner's address.
- **Heartbeats (25 December 2026).** The runners now publish an OpenAPI document (`openapi_url` on `/v1/runners`)
  that says a session's hold has to be renewed at `POST {app_url}/heartbeat` until its result is collected.
  `askSession` now sends one on every ask. That may be why sessions ended after 70 seconds. It has not been
  run in a paid session, so the models left out for being slow stay out.
- **MiniMax H3 connected (27 December 2026).** `storyboard/fal-minimax-h3-t2v`, $0.30 for 5 seconds at 768 lines,
  is the model that was still running when its session ended on 8 December. It is listed last, so no default
  changes. It is always asked for 768 lines, since its own default is 2K and costs more than the size paid for.
  It makes up to 10 seconds here. One paid run on 27
  December took just under two minutes and made its video, so a slow model now finishes: the heartbeat works.
- **Three more connected (27 December 2026).** Each is told its size, and comes after the models that were there.

  | Model | App | Sizes | Starts at |
  |---|---|---|---|
  | Kling 4.5 | `storyboard/fal-kling-45-t2v` | 480p, 1080p | 1080p |
  | Pixverse 7 | `storyboard/fal-pixverse-v7-t2v` | 480p, 720p, 1080p | 720p |
  | Pixverse Transition | `storyboard/fal-pixverse-transition` | 540p, 720p, 1080p | 720p |

  `resolutions` in `SESSION_APPS` lists what a model makes, `lengths` the lengths to choose from and `shapes` its shapes. A video starts at 720p, or the next size up from a model without it. A size it doesn't make
  becomes the next one up, never a smaller one. Transition needs a first and a last frame, so its `last_frame` is
  `"needed"`, adding one picture in Create never picks it while another model can start from one, and it is left out of OpenAI's format, which sends one picture. Where some of a model's sizes name
  their lines, one that doesn't (`--3s`) is never used for a request that does.
- **What the network lists (27 December 2026).** The control center sells 67 video models, by size, and 49 of
  them have a size at or under $0.46. Every Veo and Seedance size costs more.
- **What one payment can carry (27 December 2026).** The app no longer leaves out sizes for their price, and
  `deploy/config/signer.toml` now pays up to 0.01 ETH (about $16) and $20 for one job, where it was 0.0003 ETH and $1. An
  orchestrator also asks for a reserve of rather more than a hundred times the price (R12), so an instance that keeps the
  usual 0.05 ETH can pay for a job of up to about $0.65. A dearer one is refused before anything is paid.
- **Veo and Seedance connected (27 December 2026).** `storyboard/fal-veo-t2v` is Veo 3.1 Fast: 4, 6 or 8 seconds, wide or
  tall, never square. The network sells it at 720p for 4 seconds only ($0.60), so a longer shot, or one at 1080p, is charged
  as its 4K size ($1.40 to $2.80). `storyboard/fal-seedance-26-t2v` is Seedance 2.6: 720p, sold for 4, 7, 9 and 12 seconds and
  up from $1.96. Create offers 4, 7 and 12, since 5 seconds would be charged as 7. One paid run of each made its video.
- **Paid runs of the new models (27 December 2026).** On the live instance, once its signer had the new limit: Kling 4.5
  (5 seconds, 1080p, $1.19, two and a half minutes), Pixverse 7 (5 seconds, 720p, $0.57, just over a minute), Pixverse
  Transition (5 seconds, 720p, $0.48, just over a minute), Veo 3.1 Fast (4 seconds, 720p, $0.60, two minutes) and Seedance
  2.6 (4 seconds, 720p, $1.97, just over three minutes). All five made a good video. Both Pixverse videos are silent.
- **Luma Ray from a picture left out (27 December 2026).** `storyboard/fal-ray-32-i2v` was connected and taken out the same
  day. Two paid runs at 720p failed about 20 seconds in. The request matched fal's published format, and the picture was one
  Transition had just used. The reason isn't known: the app keeps only that the job failed. Find it before trying again.
- **Next: names from the catalogue.** The `livepeer/agent-apps` release that document comes from is reported to
  carry names, inputs and sizes for every hosted model. Reading it could replace `SESSION_APPS` and
  `SESSION_MODELS`. Ask John first whether it is meant to be relied on.
- **A video from a picture in chat (31 December 2026).** The owner attached the logo, asked for it to dance, and was told
  that nothing here could. Create had started videos from pictures since Grok Imagine Lite was connected; chat had never been
  told. It now uses the first model that needs one picture and nothing else, so not Pixverse Transition. The picture is one
  attached to the message, or else the newest in the conversation, made there or attached. The video has the picture's
  shape. The price is asked first, as for any video. The model that runs the agent never sees the picture: it is told that
  there is one and writes what should move. Changing a picture in chat isn't built, and is said in words.
- **Best first (31 December 2026).** The owner saw that Create starts on Grok Imagine Lite, "one of the worst models", and
  asked for the best first. The list was in the order models were connected, and those ahead of Lite had left the network.
  `SESSION_APPS` is now in order of quality, by people's blind votes on
  [Artificial Analysis](https://artificialanalysis.ai/video/leaderboard/text-to-video), read that day: Kling 4.5 (1270),
  Seedance 2.6 (1236), Pixverse 7 (1207), MiniMax H3 (1161), Grok Imagine (1049), Grok Imagine Lite (987), Veo 3.1 Fast
  (950). Two aren't in it: Luma Ray 3.2 goes before Grok Imagine, on the owner's earlier word, and Wan 2.2 5B goes last.
  A new model goes where its votes put it. Create and chat both start on Kling 4.5: 5 seconds at 1080p cost about $1.18,
  where Lite cost $0.15 at 720p. A request in OpenAI's format that names no model still gets Lite, since Kling costs more
  and has no 720p (`UNNAMED_VIDEO` in `apps/web/lib/public-api/openai.ts`). The owner then asked for Lite to go from
  Create altogether, so it is `outclassed`: left out while anything else there makes video from words, and still sold by
  name through the API. Muse Video 2 has 1262 and HappyWan 1195.
  From a picture the order is Kling 4.5 (1246), Muse Video 2 (1185), HappyWan (1184), then Lite (990).
- **Three more connected (31 December 2026).** Kling 4.5 from a picture (`storyboard/fal-kling-45-i2v`), Muse
  Video 2 (`…-muse-video-2-t2v`, `-i2v`, 720p, sold from 7 seconds at $0.56) and HappyWan (`…-happywan-t2v`, `-i2v`, 480p to
  1080p, $0.50 for 5 seconds at 720p). Each is sent the input its host publishes.
- **Kling 4.5 and HappyWan from a picture shown (31 December 2026).** One paid run of each through the live API, from the same
  picture: Kling, 4 seconds at 1080p, $0.79, under two minutes and a half; HappyWan, 5 seconds at 480p, $0.25, under two minutes. Both
  kept to the picture and have sound. Create and chat now start a video from a picture on Kling, and Grok Imagine Lite is
  `outclassed` there too. In OpenAI's format an unnamed model from a picture is still Lite.
- **Muse Video 2, and HappyWan from words, shown (31 December 2026).** One paid run of each through the live API, all at
  720p: Muse from words and from a picture, 7 seconds, $0.56 each, both under a minute and a half; HappyWan from words, 5 seconds,
  $0.50, about four minutes. All three followed what was asked and have sound. Every video model connected is now in
  Create except Grok Imagine Lite.
- **Not built.** A shot from a character's portrait in chat: a character is cast in words. Create has it. The mock
  agent does not ask before a video, since it spends nothing.

## 18. Changing a video someone already has

31 December 2026. Create's Edit mode was there from the start, with nothing on the network behind it. Two of the control
center's models now are:

| Model | What it does | Takes | Sold at |
|---|---|---|---|
| HappyWan Edit, `storyboard/fal-happywan-edit` | Restyles a video, or changes one thing in it | A video of 2 to 15 seconds, words, and a guide picture if wanted | 480p 3 s $0.15, 11 s $0.55; 720p 3 s $0.30, 13 s $1.30; 1080p 5 s $1.00, 30 s $6.00 |
| MiniMax H3 Recast, `storyboard/fal-h3-max-recast` | Puts someone else in a video | A video of 5 to 15 seconds and one to four photos; words are optional | 768p 5 s $1.50; 1080p 5 s $2.25, 8 s $3.60, 15 s $6.75 |

Sizes and prices are what the network listed that day, not all of them. Both models keep the video's length, movement and
sound, as their hosts describe them.

- **The video is measured before it is priced.** A model of this kind is paid for by the length of the video it is given,
  and its runner says 413 to one that is worth more than was paid, after payment. So `measureClip` reads the length, size
  and frame rate from the file's own description (an MP4 or MOV's `moov`), wherever it is in the file, without reading the
  rest. It is kept in `media_files.clip`. `clipProblem` holds it against the model's limits. The price and the start ask the
  same question, so neither says yes to what the other refuses.
- **HappyWan is paid for twice its video.** fal charges for the video given as well as the one made, both at the size
  asked for ([its page](https://fal.ai/models/alibaba/happy-wan/edit-video/llms.txt), read 31 December 2026), and a size's
  price on the network is the most its request may cost. So `charged: 2` buys 6 seconds for a video of 3, and the longest it
  can change is 15 seconds, where the network sells 30. fal is taking half off until 14 January 2027. Whether a runner counts
  that isn't known, so it may cost less than we pay for. It is never too little.
- **Recast may be paid for more than it needs.** fal charges it by a different sum, about $1.09 for 5 seconds at 768p. A video
  of 5.04 seconds is bought as 6 seconds at 1080p ($2.70), since the 5 second size at 768p ($1.50) may be held to its seconds.
- **A WebM can't be measured**, so it can't be changed. The refusal says to use an MP4 or MOV.
- **A made video is a little over its length.** "5 seconds" is 5.04, so it is charged at the next size up. Nothing is rounded down, since we don't know that a runner would.
- **Limits are in `SESSION_APPS`, as `clip`.** Recast's 5 to 30 seconds is fal's own
  ([its page](https://fal.ai/models/minimax/h3-max/recast/llms.txt)), held to the 15 the network sells. fal also refuses a
  single shot of more than 15 seconds, which that covers. It gives no limits on HappyWan's video but 45 seconds in all, so its
  size, frame rate and file size come from companies that resell it
  ([Runware](https://runware.ai/docs/models/alibaba-happywan/guides/editing-video),
  [Atlas Cloud](https://www.atlascloud.ai/models/alibaba/happywan/video-edit)), the stricter where they differ.
- **Two people are swapped from left to right.** fal's page says each photo replaces one of the main people in that order, and that words
  can say who becomes whom or what to keep. Create offers both, and only the face, as prompts to try. The model takes four photos; an
  agent can send them all.
- **Left out.** Muse Video 2 takes a video too, but how its length setting relates to the video isn't known. In fal's format
  (`docs/switching-from-fal.md`) neither model is offered, since a file given by address isn't in the library to be measured.
- **Proven on the live instance, 31 December 2026,** on one 5.0-second video, each charged as quoted: a restyle on HappyWan at
  480p ($0.55, about two and a half minutes), and on Recast at 768p one person and only the face, with Create's own prompts
  ($1.50 each, about a minute and a half). Only the face kept the clothes, and the hair nearly so. Recast's result was the
  video's exact length and HappyWan's was 0.13 seconds shorter. Two people at once hasn't been tried on a paid run.
- **Next.** Trimming a video that is too long, in Create.

## Sources

- The engine's `docs/contracts/engine.md` (async jobs, results, cancel, polling, failures),
  `payments.md` (cost classification), `events.md` and `RELIABILITY.md` (the `LPB_ASYNC_*` settings),
  all at `4b900e4`.
- The runner standard's registry at `d1e9760`, entries `openai.images.v1` and `fal.*`.
- `GET /v1/offerings` and `GET /readyz` on a local engine, 29 November 2026.
- This repository's `packages/api-client/src` (`index.ts`, `mock/store.ts`, `generation-inputs.ts`,
  `builder-access.ts`), `packages/db/src/schema.ts`, `apps/web/lib/public-api/operations.ts`, and
  `docs/media-storage.md`, `docs/database.md`, `docs/engine-m4.md`, `docs/mobile/plan.md`.
