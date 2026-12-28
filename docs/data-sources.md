# Data sources

Every API client function, whether it is live or mocked, and what blocks the mocked ones. The map itself is
`packages/api-client/src/data-sources.ts`; `MOCK_ONLY=1` forces every function to its mock.

To switch a function from mock to live: implement it in `packages/api-client/src/live/`, branch on
`resolveSource()` in `src/index.ts`, set its entry to `"live"` in `data-sources.ts`, and update this table.

| Function | Source | Endpoint (used or planned) | Token | Blocked by | Mobile |
|----------|--------|----------------------------|-------|------------|--------|
| `listOfferings` | live | `GET /v1/offerings` | none (public) | — | Slices 2–3 |
| `getCreditBalance` | live for a person's own account, mock in a workspace | `GET /v1/allowance` | builder key | What their jobs are paid from. The account page's plan and packs are still the mock provider's. | Slices 1, 6 |
| `listShowcase` | mock | instance content (config or library) | — | No engine endpoint; instance-owned. No screen reads it today: the gallery came off Home (decision 105) and waits for a discovery view. | Not used on mobile (decisions 102 and 104) |
| `listPromptStarters` | mock | instance content (config) | — | No engine endpoint; instance-owned. | Built (iOS sample) |
| `createGeneration` | live | `POST /v1/jobs` with `mode: "async"`, or `POST /v1/sessions` for a session model | builder key | Pictures whose runners declare `openai.images.v1` (`packages/api-client/src/generation/profiles.ts`), and the control center's session models listed in `SESSION_APPS` (pictures from `storyboard/fal-flux-schnell`, video from `storyboard/fal-grok-imagine-lite-t2v` first, with each model it sells by size in docs/generation.md section 17). Those run in a session: `POST /v1/sessions`, then `/heartbeat`, `/generate` and `/result` under `/v1/sessions/{id}/app`, then `POST /v1/sessions/{id}/close` (`generation/session.ts`, `docs/generation.md` section 17). Any other app is refused with `not_available`. Refused before anything starts with `too_many_in_progress`, `insufficient_credits`, `account_paused` or `busy`. Kept in the `generations` table, whose id is the job's `operation_ref`, so a submit sent again never makes a second job. A caller may send an `operation_ref` of its own: the id is then made from the account and that reference, so the same account sending it again gets the generation it started, and a different request under it is refused with `operation_ref_conflict` (`generation/reference.ts`). The mock does the same. A request's inputs are checked against the caller's library (`generation-inputs.ts`), and two session models take one: `storyboard/fal-kontext-edit` a picture to change, and `storyboard/fal-grok-imagine-lite-i2v` a first frame, each handed over as an address signed for the length of the session (`docs/generation.md`, section 5; each confirmed by a paid job). An instance the internet can't reach refuses them with `not_available`, and no other live capability takes an input (Q32, Q33). In `MOCK_ONLY` the mock takes the paths a real job can: `#wait` in a prompt holds it queued for 45 seconds and `#fail` ends it failed. What the agent makes is still a mock generation, until slice 3 of `docs/generation.md`. | Built (iOS and Android) |
| `getGeneration` | live | `GET /v1/jobs/{id}`, `GET /v1/jobs/{id}/result`, `GET /v1/jobs/{id}/cost` | builder key | Asks the engine at most once a second, and copies a finished result into storage once. `progress` is null, as the engine reports none. `credits_charged` is the quote until the engine's cost is final (`credits_final`). `image` is the picture's address on the instance. Studio reads it from any page through its own `/studio/generations/[id]`, live or mocked as this is. | Built (iOS and Android) |
| `listGenerations` | live | The instance's `generations` table, then `GET /v1/jobs/{id}` for those still open | builder key | Newest first, at most 100; `open` leaves those still queued or running. | `list_generations` |
| `cancelGeneration` | live | `POST /v1/jobs/{id}/cancel` | builder key | Only a queued job. One a runner has, and any session model, is refused with `already_started`, and another member's with `not_yours`. | `cancel_generation` |
| `quoteGeneration` | live | `GET /v1/offerings`, `GET /v1/allowance` | builder key, or none for a guest's price | The offering's higher rate in credits, with no markup while the engine debits wholesale (`docs/generation.md`, G5). `approximate` for an app priced by the second. | `quote_generation` |
| `createConversation`, `sendMessage` | live | `POST /v1/jobs` (immediate) to a language app at `/v1/chat/completions`, one job per message | builder key | The language model that runs the agent reads the end of the conversation and answers with one of five choices on its first line (`reply`, `ask`, `image`, `video`, `film`) and its words or a prompt under it (`packages/api-client/src/agent/route.ts`). An answer that ignores the form is taken as a reply, so a misread never makes anything. An attachment, a cast character or a capability picked in the composer decides the turn without asking the model. A picture is a real job, started as `createGeneration` starts one, with a session model or failing that `text-to-image`. A video is a real job with a session model (`docs/generation.md`, section 17): with "Ask before spending credits in chat" on, the agent prices it and waits for a yes, which starts it without asking the model. Film is not offered on the network. Needs the signed-in user's builder key; without one, and in `MOCK_ONLY`, the mock agent decides from the words and makes the same five choices. Paid, a fraction of a cent per message at today's rate. Not yet run against the live engine (no builder key on the development machine), see Q29 and Q30. A message may carry `memories`, at most five sentences from the person's device (`docs/memory.md`). They go into the model's instructions for that turn and are never written into the conversation. | Built (slice 2). A picture the agent makes shows in a tile spoken as "Picture". The five choices were each run on both phones on 29 November 2026 When no language app is on offer (`GET /v1/offerings`), or the one picked has gone, no job is sent and the turn says so. The web composer says it before anything is sent. |
| `extractMemories` | live | `POST /v1/jobs` (immediate) to the language app the agent would run on, at `/v1/chat/completions`, one job a call | builder key | Writes at most three short memories from the last ten messages of a conversation, for the person's device to keep (`docs/memory.md`). The instance stores none of it. The model is told what is worth a note and what never is, and `parseDrafts` drops a note already kept, one too slight and one about health, money, belief or the like. With no language model on offer it is refused as chat is. In `MOCK_ONLY` the mock writes down what the person plainly said about themselves (`mock/memory.ts`). Not yet run against the live engine: the first paid call is asked for in slice 4. | Not built on a phone. The web calls it from the chat screen (slice 2). iOS and Android follow |
| `embedTexts` | live, made by the instance itself | None. A small sentence model (`all-MiniLM-L6-v2`, 8-bit) run in a worker thread of the web app, handed to the client as its `embedder` (`apps/web/lib/embeddings`) | none. The signed-in person, for the limit | Up to 16 texts to vectors, each scaled to unit length and packed to one signed byte a number. Nothing is sent to the engine and nothing is kept. Each person is held to 120 texts a minute. On an instance without the model's files it answers `model: null` and no vectors, and a device searches by keyword. Asked for no texts it names the model and runs nothing, which is how `get_chat_availability` knows. In `MOCK_ONLY` the vectors are hashed from the words, so alike texts land near each other and search works with no model. | Not built, as above |
| `listConversations`, `getConversation`, `deleteConversation` | instance-owned store | The instance's database (`conversations`, through `ConversationStore`); in `MOCK_ONLY` this process's memory, since nothing made up goes into the database | builder key | Live storage, not mocked. Conversations are kept until deleted, on every device; no setting stops it. The web also keeps a copy in the browser (IndexedDB, `packages/user-app/src/chat/device-chats.ts`) and a message carries the recent history (`history` on `SendMessageInput`), so the instance carries on from it if it no longer has the conversation. Each conversation belongs to one person in one account. A request that names only the kind of thing ("make a video") gets a question back and no generation; the mock agent reads the next message as the rest of that request, which the live agent does from the conversation itself. A scene described with no word on picture or video ("a lighthouse at dusk") gets "picture or video?" back, since a video costs far more. A message's `agent_model` names the language model that runs the agent. A message's `character_slug` casts a character: the agent starts an `image-to-video` shot with the portrait as `first_frame` and echoes the cast on the user message; the real agent will pass the portrait as the job's image input, as an absolute URL or an upload, since the engine cannot read the app's relative paths. | Built (slice 2): send with attachments, a cast and a model; list and delete. iOS and Android keep each conversation on the phone too (one file a conversation, per person and account, gone at sign-out) and send `history` with every message, as the web does (plan §20) |

On sample data a job is priced from the sample offerings, at the instance's own markup (none where the owner pays).
It is listed in Jobs and Costs beside the sample ones, and what it cost comes out of the budget of the person or key
that ran it, until the process restarts.
A job's result on sample data is one of the clips or stills in `apps/web/public/samples`, in the shape asked for (`mock/samples.ts`), and the chat says it is a sample. An edited picture gives back the one it started from.

This table covers what is built so far. The full client is specified in `docs/architecture.md`.

## Added in slice (d)

| Function | Source | Endpoint (used or planned) | Token | Blocked by | Mobile |
|----------|--------|----------------------------|-------|------------|--------|
| `listMedia`, `deleteMedia` | live | Instance-owned: `media_files` in its database and the files in its storage | session | Uploads and what jobs made. A made item is described by its prompt; descriptions and tags wait for a capability that can look at media. | Built (slice 4) |
| `requestUpload`, `completeUpload`, `getMediaUrl` | live | Instance-owned media store (`docs/media-storage.md`): tickets and file records in the instance's database (`media_files`), the files in object storage through the S3 API, or on the instance's disk in `DATA_DIR` when no `S3_BUCKET` is set. `request_upload` (POST /api/v1/uploads) checks a file and answers with a signed address; the client sends the file straight there; `complete_upload` (POST /api/v1/uploads/{id}/complete) checks what arrived and answers with the library item; `/api/media/{id}` redirects to a short-lived signed address With `purpose: character` the file is a character's picture: only a picture is taken, and it is kept out of every library (`docs/characters.md`). | builder key; storage credentials stay on the server | `MOCK_ONLY=1` does not change where files are kept. A caller with no person or workspace behind it (a guest, or a key in `MOCK_ONLY`, where no person stands behind one) has no file library: it lists none and is refused with `account_required`. `listMedia` and `deleteMedia` include these uploads. How the engine takes an input file is open (engine-requests Q17); the instance can now hand it a signed address. | Built on iOS and Android (decision 106; storage flow 27 November 2026) |
| `listAgentModels` | live with the agent | `GET /v1/offerings` plus each language app's runners (`describeApps`, reader token, server-side) | builder key + reader | Follows the agent. When the caller has a builder key the menu lists the language models on the network, and the one picked runs the agent. Without a key, and in `MOCK_ONLY`, it lists the mock agent's models (`mock/agent-models.ts`, real open models with their published context sizes), so invented and real models are never in one list. | Built (slice 2) |
| `listCharacters`, `getCharacter`, `createCharacter`, `updateCharacter`, `deleteCharacter` | live, instance-owned store | The instance's database (`characters`, through `CharacterStore`); in `MOCK_ONLY` the sample cast and what is made, in this process's memory | none. A character is the instance's own and the engine is never asked | A character belongs to the person who made it, kept by their opaque id and never by a name, so `author` is empty and `rating`, `chats` and `calls` are zero and false (`docs/characters.md`). Its slug is set once. At most 50 a person. A suspended person's shared characters are hidden from everyone else, and deleting an account deletes its characters. Cast in a conversation, a kept character's look goes in front of what the model is asked for. A character has up to four pictures, the first of which is its portrait (`image`, `pictures`). Each is a picture of the person's own, sent with `request_upload` and `purpose: character`, which keeps it out of the library, or picked from the library. The first picture needs `rights_confirmed`. A shared character takes only pictures made on the instance, and one for adults only takes none (`rights_needed`, `photo_private`, `no_pictures_for_adults`, each a 409). A picture's file goes when the character lets go of it, and a library picture that is deleted comes off the character. A character put in a scene from their page starts a shot in Create from their portrait. No model is given the other pictures yet, which is slices 3 and 4 of that plan. | All five built on iOS and Android. New and Edit share one form with four picture slots, a tray to upload from the phone (`purpose: character`) or pick from the library, and the rights switch; Delete is confirmed first (`docs/characters.md`, slice 5) |
| `buyCreditPack`, `buyCredits`, `changePlan` | mock, through the provider interface | `budgets.getAllocation` → `GET /v1/allowance?actor_id=`; plans and packs from the provider | reader / builder key | Batteries has no plans, packs, top-ups of the user's own amount (`buyCredits`, limits from `plans.getTopUpRange`); PymtHouse isn't wired into the engine. The Batteries provider is implemented and unit-tested, and its allotment and top-ups are verified against the pinned engine (2026-11-29). A top-up takes an `operationRef`: repeating one with the same reference adds nothing more, and `OutcomeUnknown` means it may or may not have been added. On the network both refuse: credits are paid for with `startPurchase`. | Nothing is bought on phones |
| `getCreditBalance`, `getAccount` | live | `GET /v1/allowance` with the person's own key; amounts and limits from the card payment service | builder key | Where the instance sells, a balance is said in what people pay, with the markup kept back (`docs/card-payments.md`). There are no plans on the network, and `getAccount` offers amounts only where cards are taken. | Built (slices 1, 6): balance, plan and usage |
| `startPurchase`, `getPurchase` | live where the instance sells and `CUSTOMER_PAYMENTS_URL` is set, off otherwise | The card payment service (`apps/card-payments`), not the engine: `POST /v1/card-payments` with `customer`, `GET /v1/card-payments/{id}` | admin | Selling credit gives the instance's funds away, so the service takes no weaker key. On sample data a purchase is there at once, with no page to pay on. | Not on phones: purchasing is undecided |
| `listApiKeys`, `createApiKey`, `setApiKeyLimit`, `revokeApiKey`, `verifyApiKey` | live, instance-owned store | The instance's database (`api_keys`, through `ApiKeyStore`); in `MOCK_ONLY` the mock's keys in this process's memory | none. A key is the instance's own and the engine is never asked | A key is `lpi_…`, shown once, and kept as a hash (`docs/api-keys.md`). It acts as the person who made it in their own account, and what it runs is paid for with the engine key kept for them in `builder_keys`. At most 20 a person and 120 requests a minute a key. Held while its person is suspended, deleted with their account. Workspace keys are refused on a live instance until workspaces are real. The key's id is kept on each generation it starts (`generations.api_key_id`). | Not on mobile |
| `getPreferences`, `updatePreferences` | live, instance-owned store | The instance's database (`preferences`, through `PreferenceStore`); in `MOCK_ONLY` the mock's, in this process's memory | none. Preferences are the instance's own and the engine is never asked | A row a person, found by their opaque id, holding only what they changed (`docs/preferences.md`). `memory` and `makeMemories`, both on by default, say whether the agent is told what a device remembers and whether new memories are written (`docs/memory.md`). Defaults are filled in when it is read. A change is merged in one statement, so two devices changing different settings both keep theirs. Forgotten with the account. When they can't be read, adult content is not shown and the agent asks before spending. | Built (slice 6). Home, a conversation and the video studio also start from the default shape and length (`docs/preferences.md`, slice 4) |
| `deleteAccount` | mock, through the provider interface (`identity.deleteUser`) | The identity provider's user deletion | session | Batteries can't delete a user (engine question Q14); the mock provider removes the user, their allocation and plan. | Built (slice 6) |
| `runCapability` | live (owner's go-ahead, 2 December 2026) | `POST /v1/jobs` with the body as the payload, one attempt (a job that failed comes back with its id and the engine's reason, a runner's own 4xx status included), then `GET /v1/jobs/{id}/cost` | builder key | Paid, from the person's own allowance. Refused without a key of their own, and never answered with a sample on the network. Apps placed as sessions (Live, stream support, calls) aren't run from the model page. A session model (`SESSION_APPS`) is refused with `not_available`, since one request can't open and ask one. | Not on mobile |
| `getRunCost` | live | `GET /v1/jobs/{id}`, then `GET /v1/jobs/{id}/cost` | builder key | none. A run's cost is settled after its answer is back, up to a minute later, so the Playground asks until it is final. A sample run's cost is final at once | Not on mobile |

## Added in slice (e)

| Function | Source | Endpoint (used or planned) | Token | Blocked by | Mobile |
|----------|--------|----------------------------|-------|------------|--------|
| `analyseVideo` | mock | `POST /v1/jobs` against a video understanding capability | builder key | No such capability is on the network; paid. On an instance on the network it is refused with `not_available` and never answered with a sample, and the agent says it can't watch a video yet (`docs/generation.md`, G3). | Built (slice 2), through the agent |
| `startLiveSession`, `updateLiveSession`, `stopLiveSession` | mock | `POST /v1/sessions` and its update and close calls | builder key | `POST /v1/sessions` returns 501 (engine request R2). | Planned, after live sessions |
| `getLiveHealth` | mock | `GET /v1/events` for the session | builder key | The events feed returns 501. | Planned, after live sessions |
| `listLiveLooks`, `saveLiveLook`, `listLiveDestinations`, `addLiveDestination`, `removeLiveDestination` | mock | Instance-owned store; stream keys sealed server-side | session | Needs the instance database. | Planned, after live sessions |
| `startCall`, `endCall` | mock | `POST /v1/sessions` against a real-time character capability | builder key | Sessions return 501; no avatar capability on the network. | Planned, after live sessions |

## Workspaces (23 November 2026)

Shared accounts, on mocked data until PymtHouse has them (`docs/workspaces.md`; questions Q18 to Q24 in
`docs/engine-requests.md`). Every function goes through the provider interface's `workspaces` area, so each
switches to live when that provider is connected. The person's role is read from the provider on every call
and checked with `can()` in `packages/api-client/src/workspaces.ts`.

| Function | Source | Endpoint (used or planned) | Token | Blocked by | Mobile |
|----------|--------|----------------------------|-------|------------|--------|
| `listAccounts` | mock, through the provider interface | `workspaces.listForUser`, `workspaces.listInvitationsForUser`, `budgets.getAllocation` per account | session | Q18, Q19 | iOS and Android: `list_accounts`, `switch_account`, and the current account in `get_me` (`docs/mobile/plan.md` §19) |
| `createWorkspace`, `renameWorkspace` | mock, through the provider interface | `workspaces.create`, `workspaces.rename` | session | Q18 | Not on mobile |
| `getWorkspace` | mock, through the provider interface | `workspaces.get`, `listMembers`, `listInvitations`, `usage.getUsageByMember` | session | Q19, Q21 | Not on mobile |
| `inviteMember`, `revokeInvitation`, `getInvitation`, `acceptInvitation`, `declineInvitation` | mock, through the provider interface | `workspaces.invite`, `revokeInvitation`, `getInvitation`, `acceptInvitation`, `declineInvitation` | session | Q20. The mock sends no email; the invitation's link is copied from the page. | Not on mobile |
| `setMemberRole`, `removeMember`, `leaveWorkspace`, `transferOwnership` | mock, through the provider interface | `workspaces.setMemberRole`, `removeMember`, `transferOwnership` | session | Q19 | Not on mobile |
| `getMemberUsage` | mock, through the provider interface | `usage.getUsageByMember` | session | Q21, and the engine recording who a job was run for (R10) | Not on mobile |

In a workspace the existing account functions act on the workspace's account id instead of the person's:
`getCreditBalance`, `getAccount`, `buyCreditPack`, `buyCredits`, `changePlan` (owner only), `getUsage` (a
member sees their own entries), and `listApiKeys`, `createApiKey`, `revokeApiKey` (owner and admins). The mock
library, characters, conversations and keys are kept per account: a workspace's library and private characters
are shared by its members, its chats are each member's own, and a personal account keeps what it had. An API
key made in a workspace calls the instance API in that workspace (`verifyApiKey` answers with its
`workspace_id`).

The session names the current workspace (`workspaceId`); `workspaceOf` in `apps/web/lib/api.ts` asks
the provider whether the person still belongs on every request. A native app's device session record carries
the same pointer (`workspaceId` in `apps/web/lib/devices/store.ts`), written only by `switch_account` and
checked the same way, so on a phone every existing operation acts in the account the app chose.

## Builder keys at sign-in (28 November 2026)

| Function | Source | Endpoint (used or planned) | Token | Blocked by | Mobile |
|----------|--------|----------------------------|-------|------------|--------|
| `createBuilderAccess().keyFor` | live with Clearinghouse Batteries, off otherwise | `GET /v1/allowance?actor_id=` (reader), `POST /v1/clearinghouse/actors/{actor}/allocation` and `POST /v1/keys` (admin), `GET /v1/clearinghouse/grant` (reader) for the tenant a key must name, `GET /v1/jobs?limit=1` with the kept key | reader + admin, then the person's own key | Not a data-source entry: it is off, not mocked, in `MOCK_ONLY` and with any provider but Batteries, and the session then has no key. Needs a grant and a starting allowance for new accounts, chosen on the console's Funding page or in `payments.newAccounts`. Not yet run against a live engine, whose saved admin token is refused. Workspaces have no key of their own yet: what a member runs is paid from the member's own allocation until the provider has shared accounts (Q18 to Q24). | Built: the device session carries the sealed key |
| `createBuilderAccess().check` | as above | `GET /v1/clearinghouse/grant` (reader) | reader | Reads the instance's one grant with the reader token. Shown as "Keys for new sign-ins" on the console's System page; `livepeer doctor` makes the same check. | Not on mobile |

## Operator console (slice f)

The map is `OPERATOR_DATA_SOURCES` in `packages/api-client/src/operator/index.ts`; the System page shows it.
Reads use `ENGINE_READER_TOKEN`; writes use `ENGINE_ADMIN_TOKEN`.

| Function | Source | Endpoint | Token | Notes |
|----------|--------|----------|-------|-------|
| `getEngineHealth` | live | `GET /readyz` | none | Verified against the running engine. `queued_jobs` and `oldest_queued_s` are in the pin's schema; a queue with jobs in it was read from the engine's code at the pin, run over its own fakes, on 1 December 2026. |
| `listOfferings` | live | `GET /v1/offerings` | none | Verified. The user client lists only what the instance offers (`offers`, from `capabilities.allow`/`block`) and refuses to run anything else (`NotOffered`, 403 `not_offered` on the API); the same holds for `listAgentModels`. For showing, both use what the engine last said, up to 5 minutes old, while a newer answer is read behind it (`packages/api-client/src/recent.ts`). Anything that decides whether a job can run reads the engine anew. |
| `listJobs` | live | `GET /v1/jobs?limit=` | reader | Verified. No filter by state, app or actor (engine request R4). Of an answer it keeps only `storage` and `expires_at`: its type, size, hash and address are dropped. |
| `getJobDetail` | live | `GET /v1/jobs/{id}/cost`, and the instance's `generations` row with that `job_id` | reader | What a job cost and what became of it. Only the row's state, failure code and times are read, never the request, the owner or the library item. Verified unpaid against the engine's code at the pin. |
| `listUncertainJobs` | live | `GET /v1/jobs?limit=500`, then `GET /v1/jobs/{id}/cost` for up to 40 of them | reader | One cost read per job, since projections stop at 25 (R4). A cost that can't be read is null. Verified unpaid against the engine's code at the pin. |
| `listJobCosts` | live | `GET /v1/jobs/{id}/cost` for each job, 8 at a time and at most 100 | reader | The Cost column on Jobs. Sent after the list, which doesn't wait for it. A cost that can't be read is null (R4). Covered by tests against a stand-in engine; not yet run against a live one. |
| `cancelJob` | live | `POST /v1/jobs/{id}/cancel`; on 409 `job_not_queued`, `GET /v1/jobs/{id}` | admin, and reader for the read back | Owner and Member (`cancel_job`). Verified unpaid against the engine's code at the pin. |
| `getGenerationTally` | live (the instance's own state) | `generations` and `media_files`, counted | none | Waiting to be collected, lost in 30 days, files and bytes in every library. A finished job counts as waiting when the engine gave it a date to drop it. |
| `listActors` | live | `GET /v1/clearinghouse/actors` | reader | Verified against the engine at `4b900e4` on 29 November 2026. |
| `listAccessKeys` | live | `GET /v1/keys` | reader | Verified against the engine at `4b900e4` on 29 November 2026. |
| `getCostSummary` | live | `GET /v1/costs/summary?start=&end=` | reader | Verified. |
| `getSales` | live | `getCostSummary`, less (or only) the costs of the accounts that aren't (or are) customers, each `GET /v1/costs/summary?…&actor_id=` | reader | What customers ran, apart from what the team and the shared keys ran. Who is a customer comes from the instance (`apps/web/lib/operator/sales.ts`). At most 100 accounts are told apart. Checked on sample data only. |
| `getAccountCosts` | live | `GET /v1/costs/summary?start=&end=&actor_id=` for each account, 8 at a time and at most 100 | reader | Costs by customer and by team, read when that view is opened. The accounts used most recently come first. One that can't be read is null, and the page says so (R4). Covered by tests against a stand-in engine; not yet run against a live one. |
| `listRunners` | live | `GET /v1/runners?app=` | reader | Names the model behind each app (`apps/web/lib/models.ts`, media tools skipped; read as the server starts and every half hour, eight apps at a time, and shown for up to an hour, while a job waits for an answer no older than 5 minutes): language models in the agent picker, the others in the studio picker and the agent's steps: `runnerModel` reads both live description shapes (`model.name` / `limits.context_tokens`, and `model_id` / `max_context`). The one user-facing read made with the reader token; it stays on the server and only model names and context sizes reach the page. Goes away when R1 lands. |
| `issueAccessKey`, `revokeAccessKey` | live | `POST /v1/keys` for a builder's key, `POST /v1/clearinghouse/keys` for a read-only one, `POST /v1/keys/{id}/revoke` then `GET /v1/keys/{id}` | admin, and reader for the read back | Verified against a local engine at `4b900e4` on 29 November 2026. An admin key is not issued from the console: a tenant admin cannot issue one. |
| `listPeopleApiKeys`, `revokePersonApiKey` | live | No engine endpoint. The instance's own `api_keys` table, through the key service (`docs/api-keys.md`). The list is the newest 500 keys | none | In mock-only mode, the mock's keys as the demo person's. Checked by hand against a stand-in engine on 4 December 2026. |
| `listSharedApiKeys`, `createSharedApiKey`, `revokeSharedApiKey` | live | The instance's own `api_keys` table, with an engine account for each: `POST /v1/clearinghouse/actors/{id}/allocation`, `POST /v1/keys`, and to revoke `POST /v1/keys/{id}/revoke` and `POST …/allocation/revoke` (`provider.budgets.closeAllocation`). What each spent is `provider.budgets.getAllocation`, and more is added with `topUpAllocation` | none where the provider is Clearinghouse Batteries. With any other the list is null and the page offers personal keys only | `docs/api-keys.md` §12. Tested against a stand-in; not yet run against a live engine. |
| `listKeyNotices`, `setKeyNotices`, `removeKeyNotices`, `testKeyNotices` | live | The instance's own `api_key_notices` table. No engine call. A test calls the address itself | none where there are shared keys | `docs/api-keys.md` §13. In mock-only mode addresses are held in memory and nothing is called. Tried on the live instance on 26 December 2026 |
| `setActorStatus` | live | `POST …/allocation/status` | admin | Not verified, same reason. |
| `getOverview` | mock (derived) | jobs + cost summary | reader | Counts and network cost are live, one cost summary per day of the chart (the engine has no figures per day). Where the instance sells, revenue and the people counted are its customers', and the cost is everyone's (`getSales`), which adds a read a day for each account of its own that ran something. Today starts at the reader's midnight, which the browser says in the `lp_zone` cookie, and where the server runs until it has. Home, Funding and the console's sidebar also work out from its days whether funds are running low (`spendStanding`); the sidebar's is kept for a minute. Revenue is delivered work's cost at the default markup until a provider reports charges. |
| `getMoneySeries` | mock (derived) | `getCostSummary` for each step | reader | Home's chart: revenue and network cost by the hour for today, by the day for 7 or 30 days, by the month for 12. Costs are live, one cost summary for each step that has begun and one for the same length of time before, 8 at a time; where the instance sells, one more for each of its own accounts that ran something, as in `getSales`. A month is 31 reads or more, so Home shows first and the chart follows. The other three ranges are read after it, one at a time, and each is kept for a minute (`keptMoney`). Hours and days are the reader's. Revenue is an estimate, as in `getOverview`. Figures by day from the engine would make it one read. Checked on sample data only. |
| `readClearinghouseWallet`, `readClearinghouseFunds`, `readEthPrice` | live | No engine endpoint. On Arbitrum One: `eth_getBalance`, and `eth_call` to Livepeer's TicketBroker (`getSenderInfo`) and RoundsManager (`currentRound`) and to Chainlink's ETH / USD feed. Through `ARBITRUM_RPC_URL`, or Arbitrum's public RPC when that is empty | none: public figures | Asked for the wallet in `PAYER_ADDRESS`: in the Compose bundle the one `./livepeer` made, and on any other instance the one that is named there. What is left, everywhere it is shown, is the lower of the grant and what this wallet has set aside (`payingWallet`, which has sample figures in `MOCK_ONLY`). Not mocked in `MOCK_ONLY`, and not asked then either: someone could send real ETH to an invented address. With no answer the page says so and asks again. The engine's own `GET /v1/clearinghouse/wallet` needs a clearinghouse admin key, which can do far more than read this. |
| `provider.cards.limits`, `start`, `read` | live where `CARD_PAYMENTS_URL` is set, off otherwise | The card payment service beside the clearinghouse (`apps/card-payments`), not the engine: `GET` and `POST /v1/card-payments`, `GET /v1/card-payments/{id}` | reader | `docs/card-payments.md`. On sample data a payment is there at once, with no page to pay on. |
| `listComputeOperators` | derived from `listJobs` | — | reader | Live when jobs are live. |
| `getModelRecord` | derived from `listJobs` | `GET /v1/jobs` | reader | One model's part of the latest 200 jobs. The engine can't filter jobs by app, so a model used rarely may have none among them. Live when jobs are live. |
| `setComputeOperatorBlocked` | mock | — | — | The engine has no allow or block list for routing. |
| `listPayments`, `refundPayment`, `getBillingSettings`, `updateBillingSettings` | mock | provider or card processor | — | Who collects payment is open question Q2. |
| `getCapabilitySetting`, `updateCapabilitySetting`, `resetCapabilitySettings` | live (the instance's own state) | What the console saved, laid over the config the instance was deployed with (`capability_settings`), through the `CapabilityStore`; reset forgets it. In the effective config: switched off is an exact entry in `capabilities.block`, markup is `pricing.markup.perApp[app]` | — | Users are served and priced from the same file, so a change applies on their next request. |
| Provider: grants, allocations, plans, credit packs (list, create, edit), usage, users | per `payments.provider` | see the provider interface | reader / admin | `mock` by default; `batteries` reads allocations and grants through the engine. |
| `listWorkspaces`, `getWorkspace`, `setWorkspaceStatus` | mock | `provider.workspaces.list`, `get`, `listMembers`, `listInvitations`, `setStatus`, with `budgets.getAllocation`, `plans.getUserPlan` and `usage.getUsageByMember` for each | reader / admin | Blocked by Q18 to Q24. A workspace's plan and top-up use the same provider functions as a user's, given the workspace's id. Invitation links are never sent to the console. |
| Instance settings | real | writes `instance.config.json`, validated | — | Read-only when the file is mounted read-only (the Compose bundle). |
| Doctor | real | probes engine and tokens | reader, admin | Same checks as `livepeer doctor`. |
| `operators().signIn`, `role`, `operators`, `invitations`, `invite`, `revoke`, `read`, `accept`, `add`, `setRole`, `remove` (`apps/web/lib/operators`), and `teamManagement()` over them | live (the instance's own state) | Postgres: `operators`, `operator_invitations` | none (no engine call) | The team that runs the instance and its invitations (`docs/operator-invitations.md`). Holds the provider's opaque user id, a role and a sealed name and email; an invitation is a hash of its token, a role and an expiry, with no address. |
| `listPersonInvitations`, `createPersonInvitation`, `revokePersonInvitation` (operator client), over `personInvitations()` (`apps/web/lib/invitations`): `create`, `list`, `revoke`, `read`, `redeem`, `admittedBefore`, `forget` | live (the instance's own state), in mock-only mode too | Postgres: `person_invitations`, `person_invitation_joins` | none (no engine or provider call) | Links that let new people make an ordinary account while sign-up is by invitation or closed (`docs/developer-only-instance.md`, S10). A link is a hash of its token, a name the operator gave it, how many people it admits and an expiry. Who came through it is kept by id only; names are read from sign-in when the list is shown. |
| `provider.identity.isKnown` | per `payments.provider` | mock: the user exists. Batteries: an allocation exists for the id | reader | Decides who may sign in when sign-up is `closed` or `invite`. PymtHouse to follow (Q25). |
| `peopleDirectory` (`keycloakDirectory`) | live where sign-in is Keycloak | Keycloak's admin API: `GET /console/realms/{realm}/users` (`search`, `max`) and `/users/{id}`, with a token from the sign-in client's service account (`client_credentials`, scope `kc-admin-api`) | `OIDC_CLIENT_SECRET` | Names, emails and search for the console's Users list and person page, and names on the phones' list (`operator_list_users`). Read when shown and never copied (see `docs/sign-in-keycloak.md`, "People in the console"). With the provider's own people (mock, PymtHouse) those are used instead. Another OpenID provider shows ids. |
| `operatorCan`, `OPERATOR_ROLE_COPY` | pure (`packages/api-client/src/operator/roles.ts`) | — | — | What an owner, a member and a viewer may do. A viewer's console is built with the reader token only. |

## Instance API and MCP

`/api/v1/*` and `/api/mcp` call the same API client functions as the interface, so each operation is live or
mocked exactly as its function is above. A person's API key is checked in the instance's own database
(`verifyApiKey`, `docs/api-keys.md`). The caller is then the person who made the key, in their personal
account, with the engine key the instance keeps for them, so a job a key starts spends that person's
allowance. A key manages nothing about the account: the operations that need a signed-in person refuse it with
`account_required`. A key whose person is suspended is refused with `account_suspended`, and one used more than
120 times in a minute with `rate_limited`.

An agent someone signed in to (`docs/agents.md`) is that person at `/api/mcp`, with what a personal key may do and no
operator tools. Connections are live on every instance, in `agent_connections`, and are never mocked.

`/skill.md` calls no API client function: it is written from the instance's config. Nor does `/setup.md`, which is a file of the repository's.

## Native apps

The iOS and Android apps have no data-source map and no mock layer of their own. They call the instance's
`/api/v1`, whose operations call the functions above, so a function that goes live goes live for mobile too.
Development and tests point a build at an instance started with `MOCK_ONLY=1`. The **Mobile** column above
says which slice of `docs/mobile/plan.md` uses each function.

Two reads exist for clients that can't run the web's own code. Neither is in the data-source map: one reads
the instance config, the other is derived.

| Operation | Source | Reads | Token |
|-----------|--------|-------|-------|
| `get_instance` | config | `instance.config.json`: name, logo, theme overrides (resolved to sRGB hex), surfaces, the apps built for it (`mobile`), sign-in methods, content settings, home backdrop | none |
| `list_capability_labels` | derived from `listOfferings`, runner models (`describeApps`, reader token, server-side) and `listAgentModels` | The readable name of each capability and of each model the agent runs on, by the rules in `packages/user-app/src/lib/capability-menu.ts` | none |
| `list_agent_model_menu` | derived from `listAgentModels` | The agent's model menu, one row per model, by `agentModelEntries` in the same file | none |
| `get_chat_availability` | derived from `listAgentModels`, `listOfferings` and `embedTexts` asked for no texts | Whether memories can be written and whether vectors can be made (`memory`), and whether the agent has a language model to answer with, by `chatUnavailable` in `apps/web/lib/catalogue.ts`, the rule the web's composer uses. Always available on a mock instance, whose agent answers by itself | none |
| `list_studio_mediums` | derived from `listOfferings` | The studio's mediums and modes, by `describeStudio` in `packages/user-app/src/studio/mediums.ts`: each mode's capability, whether it is on offer and whether it needs an input. Modes the operator withdrew (switched off, or not placed in the studio) are left out, and a medium with none left is too | none |
| `get_privacy` | derived from the instance config (whether it has the user app) | Who can see a job, by `describePrivacy` in `packages/user-app/src/settings/privacy-tiers.ts`. Settings ▸ Privacy on the web draws the same account as a table, from `privacyAccount` beside it | none |
| `quote_generation` | live (`quoteGeneration`) | What one result of a draft costs, whether that is an estimate and whether the balance covers it | none, or the person's own |

Every `GET` answers with a weak `ETag` and `Cache-Control: private, no-cache`; a client that sends it back
as `If-None-Match` gets `304` with no body while nothing has changed. Both apps do, so following a long
render costs almost nothing.

**Device sessions** belong to the instance, not the engine or the provider, so they aren't API client
functions either. They are kept by `apps/web/lib/devices` behind the `DeviceSessionStore` interface: in Postgres
(`device_sessions`, `device_sign_in_codes`). The store holds
an HMAC of each token keyed with `SESSION_SECRET`, never the token, and the user's builder key sealed with
the same secret.

**Browser sessions** are the instance's too. `apps/web/lib/browser-sessions` keeps them behind the
`BrowserSessionStore` interface, in Postgres (`browser_sessions`). The cookie holds a random token and
nothing else. The row holds what the browser calls itself ("Chrome on macOS"), who signed in, their standing, the account they are working in and their
builder key, sealed. A session ends 30 days after it was last used, and at sign-out, suspension and account
deletion (`docs/web-sessions.md`).

| Operation | Does | Token |
|-----------|------|-------|
| `create_device_session` | Exchanges the one-time code from a native sign-in, with its PKCE verifier, for a device session | none (the code is the credential) |
| `end_device_session` | Signs the calling device out | its device session |
| `list_accounts` | The accounts the person can work in (`listAccounts`): their own and each workspace with their role and its balance, which is current, and invitations waiting, each without the link that answers it | a device, browser session | iOS and Android |
| `accept_invitation`, `decline_invitation` | Answers an invitation waiting for the signed-in person, by its id (`acceptInvitation`, `declineInvitation`). The id is looked up in their own waiting invitations (`listAccounts`), so it can't answer anyone else's, and the link that answers an invitation never leaves the instance. Accepting from a device session also points it at the workspace | a device, browser session | iOS and Android |
| `switch_account` | Works in another of the person's accounts: checks they belong (`listAccounts`), then writes the workspace's id on the device session record. Refused to anything but a device session (`device_only`) and left out of MCP | a device session | iOS and Android |
| `get_me` | The signed-in person, their balance (`getCreditBalance`) and their `role`, so an app knows whether to offer the console; `team_role`, their role on the team (owner, member or viewer), which Profile shows; and `account`, the account they are working in | a device, operator device or browser session |
| `list_devices`, `revoke_device` | The person's device sessions; sign one out | a device or browser session |
| `list_agents`, `set_agent_limit`, `disconnect_agent` | The agents connected to the person's account; the most one may spend in a month and in a day; disconnect one | anyone signed in. Not a tool for agents |
| `operator_list_trusted_apps`, `operator_trust_app`, `operator_stop_trusting_app` | The apps an owner runs and trusts to sign people in without asking them | anyone on the team reads; an owner changes. The instance's own `trusted_apps` table |
| `operator_list_team_agents`, `operator_add_team_agent`, `operator_set_team_agent_status`, `operator_set_team_agent_permissions`, `operator_replace_team_agent_key`, `operator_remove_team_agent` | The agents on the team that runs the instance (`docs/team-agents.md`) | anyone on the team reads; an owner changes. The instance's own `team_agents` table |
| `operator_list_service_alerts` | What was wrong with the service, and when it was right again. Noted on each round of checks and when a console is open, by what Status counts as wrong | anyone on the team reads. The instance's own (Postgres) |
| `operator_cancel_job` | Cancels a job that is still waiting: `cancelJob` | an owner or a member, for any waiting job; an agent on the team, for one it has taken that has waited 10 minutes, within its limit (`docs/team-agents.md`, section 9). Not for phones |
| `operator_list_job_claims`, `operator_claim_job`, `operator_release_job` | Which job each agent on the team is looking into (`docs/team-agents.md`, section 8). Taking one first finds it in the engine's newest jobs | anyone on the team reads; only an agent takes or lets go. The instance's own `team_agent_claims` table |
| `operator_list_findings`, `operator_post_finding`, `operator_close_finding`, `operator_approve_proposal` | What the agents on the team found, and the changes they propose or make (`docs/team-agents.md`, sections 7, 10 and 11). Approving makes, and so does posting one an owner lets the agent make itself, the change with `updateCapabilitySetting`, `setActorStatus`, `topUpAllocation` or `cancelJob` | anyone on the team reads; only an agent posts; an owner or a member closes; whoever may make a change themselves approves it. The instance's own `team_agent_findings` table |
| `list_sign_in_methods` | How the person signs in: passkeys, accounts elsewhere, a password. Read from Keycloak each time (`/users/{id}/credentials`, `/federated-identity`) and kept nowhere; `readable` is false with another provider. Sample people under `MOCK_ONLY` | a device or browser session |
| `list_browser_sessions`, `revoke_browser_session`, `revoke_other_browser_sessions` | The browsers the person is signed in on; sign one out, or all but the one asking | a device or browser session |

**Operator device sessions** (`aqo_…`) are what let an operator's phone open the console (`docs/mobile/plan.md`
§18). They are a separate record, token and file from users' device sessions: `apps/web/lib/operator-devices`
keeps sessions, pending sign-ins and pending nonces, and the audit log (the newest 10,000 changes, and 2,000 other entries), behind
`OperatorDeviceStore` and `AuditStore`: in Postgres (`operator_device_sessions`, `operator_sign_in_codes`,
`operator_challenges`, `operator_push_tokens`, `operator_phone_notice_dismissals`, `operator_audit`). A person's name and email are sealed with
`SESSION_SECRET`, never in the clear.
The store holds an HMAC of each token, code and nonce keyed with `SESSION_SECRET`, the phone's P-256 public
key, and no builder key. A session ends after 7 days unused, 30 days after it was made, on sign-out or
revocation, at five refused proofs in a row, when the person is suspended or loses the operator role in the
console, or when `SESSION_SECRET` changes. With `surfaces.mobileConsole` off every request carrying one gets
403 `mobile_console_off`.

The engine's reader and admin tokens stay inside `buildOperatorClient()` on the server, as for the web
console. A phone sends its `aqo_` token and, for a change, an `X-Operator-Proof`; it receives JSON.

| Operation | Does | Token | Mobile |
|-----------|------|-------|--------|
| `create_operator_device_session` | Exchanges the one-time code from an operator's native sign-in, with its PKCE verifier and the phone's public key, for an operator device session | none (the code is the credential) | iOS and Android (plan §18.8) |
| `delete_operator_device_session` | Signs the phone out of the console | its operator device session | iOS and Android |
| `create_operator_challenge` | A single-use, 60-second nonce: to unlock, or for one named change and the hash of its input | its operator device session | iOS and Android, to unlock and for each change |
| `unlock_operator_device_session` | Opens reads for 5 minutes, for the phone key's signature over an unlock nonce | its operator device session | iOS and Android |
| `operator_status` | Health (`getEngineHealth`), today's figures (`getOverview`), failures in the last hour (`listJobs`, without cancelled ones), how long the oldest job has waited, whether funds are low or gone (`provider.budgets.listGrants` and `getOverview`, up to a minute old) and open reports, with the list of what needs attention | the operator role; on a phone, unlocked | iOS and Android: the Status screen |
| `operator_overview`, `operator_health`, `operator_list_jobs`, `operator_list_users`, `operator_list_reports`, `operator_list_result_reports`, `operator_open_reported_result` | The console's reads a phone may make. Jobs take `status` (`queued` for those waiting) and `before`; users take `query` | the operator role; on a phone, unlocked | iOS and Android use `operator_list_jobs` (Jobs and a job's page), `operator_list_users` (Users, a user's page) and the three about reports (Reports, a report's page). Stage 2 also uses `operator_overview` (Revenue and margin) and `operator_health` (System); |
| `operator_costs`, `operator_list_grants`, `operator_list_plans`, `operator_list_compute`, `operator_list_capabilities` | Stage 2's reads: network cost by outcome and capability (`getCostSummary`), grants (`provider.budgets.listGrants`), plans (`provider.plans.listPlans`), compute operators from recent jobs (`listComputeOperators`, mocked), and every discovered capability with whether the instance offers it (`listOfferings` with `getCapabilitySetting` and the capability labels) | the operator role; on a phone, unlocked | iOS and Android stage 2 (More) |
| `operator_new_accounts` | What a new account starts with, in one sentence, and the grant it comes from (`provider.budgets.listGrants` and the console's saved choice, the same two the web's Funding page reads). Read only: choosing is `setNewAccountsAction` on the web | the operator role; on a phone, unlocked | iOS and Android: the top of More ▸ Grants |
| `operator_resolve_report`, `operator_resolve_result_report`, `operator_set_user_status` | The three changes about reports and people that a phone may make | the operator role; on a phone, a proof each time | iOS and Android |
| `operator_list_devices`, `operator_revoke_device`, `operator_revoke_all_devices` | The phones enrolled for the console, each with whether alerts reach it; revoke one or all | the operator role, web or API only | Not on mobile |
| `operator_list_passkeys`, `operator_remove_passkey` | Your own passkeys for confirming a change in the console, kept by the instance (`docs/confirm-in-place.md`); remove one | the operator role, web or API only | Not on mobile |
| `operator_list_audit` | Every change made in the console, from the web, a phone or the API, narrowed by kind, person or time, and what the team's phones did and were refused, with each alert sent to one | the operator role, web or API only | Not on mobile |
| `operator_get_alerts` | This phone's alerts: whether the instance can send to its platform, which kinds are on, when they end. Never the push token | its operator device session, unlocked | iOS and Android: More ▸ Alerts (plan §18.8) |
| `operator_set_alerts` | Chooses the kinds and where to send them (`kinds`, `push_token`, on iOS `environment`); no kinds turns alerts off | its operator device session, a proof each time, bound to the push token | iOS and Android: More ▸ Alerts |
| `operator_test_alert` | Sends this phone "Alerts reach this phone.", three an hour | its operator device session, a proof each time | iOS and Android: More ▸ Alerts |

**Alerts to operators' phones** (plan §18.9) are sent by the instance itself, straight to Apple and Google
with the publisher's own credentials (`APNS_KEY`, `APNS_KEY_ID`, `APNS_TEAM_ID`, `FCM_SERVICE_ACCOUNT`), from
`apps/web/lib/push`. They are not API client functions and have no mock in the data-source map: in mock-only
mode the sender only records what it would have sent, in `push_outbox`, and offers both
platforms. What triggers an alert is read through the operator client's existing functions (`getEngineHealth`
every minute and `listJobs` every five, on a client holding the reader token and no admin token) and from the
instance's own reports. Neither real sender has been run against Apple or Google yet.

Every other operator operation has no `mobile` mark and is refused to a phone with 403 `web_only`.
`operator_list_jobs` filters and pages by cutting from the engine's newest 500 jobs, because `GET /v1/jobs`
takes only a limit (see `docs/engine-requests.md`).

**Reports, blocks and characters taken down** belong to the instance too: the app stores require them of an
app where people share characters. `apps/web/lib/moderation` keeps them behind `ModerationStore`: in Postgres
(`character_reports`, `character_blocks`, `hidden_characters`). A kept character's maker is kept on a report and a
block by their opaque id, so a block hides everything else they made and the operator's queue can name them from
sign-in when it is read. Who reported is kept, so a second report from the same
person updates the first, and is never sent to anyone. `list_characters`, `get_character`, the web's
characters pages and Home's cast all leave out what the operator took down and what the person blocked.

**Reports of results** are kept beside them (`result_reports`, `ResultReportStore`): the library item's id, the
workspace whose library it is in, and never a copy of the words or the file. A reply's words are kept until it is decided. One sent with an API key keeps the
key's name and the app's id for its user as well. Both kinds are filed through
`fileReport` (`apps/web/lib/moderation/filing.ts`), from the web and the API alike, which alerts the team to a new one.

| Operation | Does | Token |
|-----------|------|-------|
| `report_character` | Files a report of a shared character with a reason and a note | a device or browser session |
| `block_character` | Hides a character and everything by its author from the person | a device or browser session |
| `operator_list_reports`, `operator_resolve_report` | The console's queue; keep a character up or take it down | the operator role |
| `report_result` | Files a report of something made here, from the caller's own library (or the workspace they are working in), with a reason and a note. An app adds `end_user`, its own id for whichever of its users reported it. An upload can't be reported, nor what `run_capability` answered, which is not kept. A person can have 20 of their own reports open, of results and replies together (`MAX_OPEN_REPORTS`); one more is refused with `too_many`. An API key's aren't limited | a person, their agent, or an API key |
| `report_reply` | Files a report of one of the agent's replies, with the message it answers. The words are the instance's own copy of the conversation, or the ones the device sends once the instance no longer has it. They are kept with the report and erased when it is decided, or when the account that sent it is deleted. Counted with `report_result` towards the 20 | a person, their agent, or an API key |
| `get_result_report` | How a report the caller sent was decided, so an app can delete its own copy | the same account |
| `operator_list_result_reports`, `operator_resolve_result_report` | The same queue's results; leave one, or delete it from its library. A reply can only be left: it is kept by whoever got it. The words and the file are there only while the report is open | the operator role; opening and deciding need `resolve_report` |
| `operator_open_reported_result` | Where a phone can read a reported file, for a few minutes. The web console goes through `/console/reports/results/{id}/file` instead | the operator role with `resolve_report`; on a phone, unlocked |

A mock-only instance still accepts one documented key, `MOCK_ONLY_DEMO_KEY`, for tests and scripts;
`verifyApiKey` refuses it unless `MOCK_ONLY=1`. The apps no longer send it: they sign in.

Suspending a user (`setActorStatus` to paused, from the console or `operator_set_user_status`) also ends their
device sessions and any operator device session they hold.

## Owner and merchant (15 December 2026)

| Function | Source | Endpoint (used or planned) | Token | Blocked by |
|----------|--------|----------------------------|-------|------------|
| `listJobs` in the user client (a person's own) | live, mock without a builder key or in a workspace | `GET /v1/jobs` | builder key | — |
| `getUsage` | live, mock in a workspace, without a builder key or in mock-only mode | `GET /v1/costs/summary?start=1970-01-01T00:00:00Z` for the totals since the account began, and the latest 25 of `GET /v1/jobs`, each with `GET /v1/jobs/{id}/cost` | builder key | A workspace's, by member, waits for Q21. The engine doesn't say which of a person's keys ran a job, so `key_id` is null. Where the owner pays, amounts keep their tenths of a cent. |
| `provider.customers.*` (`list`, `upsert`, `setLimit`, `listUsage`, `listKeys`, `createKey`, `revokeKey`) | mock | PymtHouse's customers, in its documented shape | — | The provider package (H20). A customer made here can't run a job on the network. |
| Payments received, processor, tax | mock | The payment provider | — | The provider package (H20) |
