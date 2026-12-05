# Making a person's usage real

5 December 2026. A plan for approval. Nothing here is built.

Settings ▸ Usage shows sample data on every instance, the live one included. This plan moves it onto what
the person really spent, on the web and on both phones, and fixes the console's person page, which has the
same gap.

Section 2 lists the decisions that are the project owner's. Each has a recommendation. The rest of the
plan assumes the recommendations.

## 1. What is true today

### 1.1 The app

- `getUsage` is `mock` in the data-source map, and it reads `provider.usage`. `apiFor` in
  `apps/web/lib/api.ts` passes no provider, so the user app's client always has the mock provider. This is
  the same cause as the plan page showing sample plans on live. Even with the Batteries provider passed in
  it would not work, because Batteries has no usage for one person and its three usage functions refuse.
- `getCreditBalance` already shows the way out. On a network instance, for a person's own account, it
  skips the provider and reads `GET /v1/allowance` with the person's own builder key.
- Three screens read `get_usage`. The web's Settings ▸ Usage, and the Usage page in Settings on iOS and
  on Android. Each shows credits used, jobs run, a list by capability and 25 recent entries.
- The console's person page has a Usage panel that reads `provider.usage.listUsage`. With Batteries that
  refuses, the page catches it, and the panel says "No usage yet." for everyone. Its source badge is a
  hard-coded "mock".
- In a workspace `getUsage` and `getMemberUsage` read the mock provider. Workspaces are not real on a
  live instance yet, so this plan leaves them alone.

### 1.2 What real sources exist

Read from the engine's contracts and OpenAPI at the pin (`4b900e4`), and from this repo. No call was made
to the live instance for this plan.

| Source | What it knows | What it lacks |
| --- | --- | --- |
| The engine, read with the person's own builder key | Every job that could spend from their allocation, whoever started it. `GET /v1/jobs` lists their own jobs newest first, paged with `before`, each with its app, state, times and `operation_ref`. `GET /v1/jobs/{id}/cost` and `GET /v1/costs/projections` (the newest 25) give what each took from the allocation. `GET /v1/costs/summary?start=&end=` totals a window by app and by class | No figures per day. No job count per app. No filter on the jobs list. Nothing about which API key or which surface started a job. It calls a session job delivered once the session opens, whatever happens after |
| The instance's `generations` table | For a generation, the key that started it (`api_key_id`), how it really ended, and whether what it cost was given back (`given_back_at`) | No price, by design. Only generations, so no chat messages and no runs from the model page. A row goes when its library item is deleted, and a failed one is forgotten after 30 days |
| The Batteries allocation (`GET /v1/allowance`, own key) | `granted`, `spent` and `available`, for all time | No entries. A person can't read what was added or when. The tenant's usage rows are for an admin or auditor only, and they name no app |

So the engine is the only source that has every paid job with its time and its cost, and a person's own
key can read all of it. The reader and admin tokens are not needed for a person's own usage.

## 2. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| U1 | Which source is the truth for what a person spent and when? | The engine's jobs and costs, read with the person's own builder key. The instance's generation record only adds what the engine can't know (U6, U7). The allocation gives the all-time figure. Nothing about usage is stored in the instance's database, so there is still no second ledger. |
| U2 | Where does the live read sit in the API client? | Beside the balance. `getUsage` on a network instance, for a person's own account with a builder key, reads the engine directly (`packages/api-client/src/live/usage.ts`). The provider interface keeps its `usage` area for a provider that charges retail (PymtHouse), and Batteries keeps refusing there. The map says `getUsage` is live for a person's own account and mock in a workspace, as it says for the balance. |
| U3 | What does a network instance show when there is no builder key (a provider that makes none, or a session from before keys)? Today it would fall through to sample data. | Never sample data on the network. The page says "No usage yet" with a line that nothing has been run from this account. Sample data stays in `MOCK_ONLY` and local development without an engine. |
| U4 | Credits or dollars? | Credits only, for a person. The fee in dollars times `creditsPerUsd`, with no markup, which is what leaves the balance today (G5). The person-facing shape drops `wholesale`, which phones receive today and never show. A chat message costs a fraction of a credit, so amounts under 10 show two decimals (0.03) and larger ones are whole. |
| U5 | What does the page show? | A range (U9). Then four parts. Credits used in the range, with the all-time figure from the allocation under it. Credits by day (U10). Credits by kind of work (pictures, video, chat, music, other), with the models under each. A list of jobs, newest first, each with what it was, when, how it ended and what it cost. |
| U6 | Does work done by API key or by the agent show separately? | As a small label on a job's row, not as separate totals. A generation a key started says "API key" and the key's label, from the instance's record. The agent's words say "Chat". A run from the model page says "Run". Totals by key would mean reading every job in the range one by one, and the engine has nowhere to record a key (R10 already asks). A generation whose record is gone shows with no label. |
| U7 | What does a failed job that was paid for show? | Its row says "Failed" and "Given back" in place of the amount once the instance has given it back. The total counts what the engine counted, and a line under it says how many credits were given back in the range, since a give-back raises the balance and does not lower what was spent. The instance record also corrects a session model's job, which the engine calls delivered when the generation later failed. |
| U8 | What does an `uncertain` job show? | "Not confirmed. You may have been charged." and the amount once the engine has settled it. It counts in the total from that moment. It is never marked given back, because the instance never gives one back and an operator's top-up is not tied to a job. |
| U9 | Which time ranges? | The last 7 days and the last 30 days, 30 by default. That matches the engine's own default window and the 30 days the instance remembers a failed generation, so the labels in U6 and U7 are right for everything in range. All time is one figure from the allocation. Longer ranges wait for the engine to total by day. |
| U10 | Credits by day. The engine has no figures per day, so this is one summary call per day, as the console's Overview already does. | Build it, as its own slice, so it can be dropped. Days are the person's own, from the time zone their browser or phone sends, and UTC without one. Days that are over are kept in the server's memory for ten minutes so a reload does not ask 30 times. A request to the engine for day buckets goes in `docs/engine-requests.md`. |
| U11 | Which jobs are listed? | Every job the engine has in the range, 25 at a time, with Show more. One that cost nothing (cancelled, nobody could take it) says "Not charged". Leaving those out would make pages of uneven length and hide why a balance did not move. A job still settling says "Pending" and shows what it has cost so far. |
| U12 | Job counts by kind. The summary has fees by app and no counts. | Drop the count from each kind's row, in the type, the mock and all three apps. Keep one "Jobs" figure for the range, which the summary does give. The real response wins over the mock, as the rules say. |
| U13 | Does a job's row lead anywhere? | A generation that made something still in the library links to it. Nothing else does. There is no job page for a person. |
| U14 | Does the console need anything? | One fix. The person page's Usage panel reads the engine with the reader token. The last 30 days for that person from `GET /v1/costs/summary?actor_id=`, in dollars by app and class, and their jobs among the newest 500, since the jobs list has no filter by person (R4). The badge says where it came from. No new page. |
| U15 | Workspaces. | Unchanged. In a workspace the page stays on the provider's mock until workspaces are real, and the map says so. |
| U16 | Checking it on the live instance. | No paid job is needed. After the first slice is merged with your go-ahead, you open Settings ▸ Usage on the live instance and compare it with the console's Costs for your account. I write down what was seen. Before that the slice is checked against a local engine at the pin run over its own fakes, unpaid. |

## 3. Which functions change

| Function | Today | After | Engine routes | Token |
| --- | --- | --- | --- | --- |
| `getUsage` | Mock, through the provider | Live for a person's own account. Takes `range` (`7d` or `30d`), `before` and `timeZone`. Mock in a workspace and in `MOCK_ONLY` | `GET /v1/jobs`, `GET /v1/costs/projections`, `GET /v1/jobs/{id}/cost`, `GET /v1/costs/summary`, `GET /v1/allowance`, and the instance's `generations` rows by id | the person's builder key |
| `getMemberUsage`, `getWorkspace` | Mock | Unchanged | | |
| `get_usage` (`/api/v1/usage`) | No input | `range`, `before`, `time_zone`. Works with an API key, which acts as its person | | |
| Operator `getUserUsage` (new) | The page calls `provider.usage.listUsage` | Live with an engine, mock without | `GET /v1/costs/summary?actor_id=`, `GET /v1/jobs?limit=500` | reader |
| `GenerationStore.byIds` (new) | | The account's own rows among a list of ids, for the labels in U6 and U7 | none | |

### The shape

```ts
interface Usage {
  range: { start: string; end: string };
  /** Credits the engine has counted in the range, pending ones included. */
  credits: number;
  /** Paid jobs in the range, and how many of them are still settling. */
  jobs: number;
  jobs_pending: number;
  /** Credits given back in the range for work that failed. */
  given_back: number;
  /** Everything this account has spent. Null when the allocation can't be read. */
  all_time: number | null;
  by_kind: Array<{ kind: string; credits: number; apps: Array<{ app: string; credits: number }> }>;
  /** Null until slice 2, and when the range can't be read by day. */
  by_day: Array<{ day: string; credits: number }> | null;
  entries: UsageJob[];
  /** Pass as `before` for the next page. Null on the last. */
  next: string | null;
}

interface UsageJob {
  id: string;
  app: string;
  created_at: string;
  status: "delivered" | "failed" | "cancelled" | "uncertain" | "pending" | "running";
  /** Null while nobody can say. */
  credits: number | null;
  given_back: boolean;
  source: { kind: "key"; label: string } | { kind: "chat" } | { kind: "run" } | null;
  media_id: string | null;
}
```

A page after the first carries only `entries` and `next`. The mock answers in the same shape from the
sample entries it has now, so a mock-only instance shows what a real one will.

### How one page is read

1. `GET /v1/jobs?limit=25` with `before` when paging, stopping at the start of the range.
2. `GET /v1/costs/projections` for the newest 25 costs in one call, then `GET /v1/jobs/{id}/cost` for any
   job it didn't cover, a few at a time.
3. The instance's own rows for those jobs whose `operation_ref` is a generation's id. The instance makes
   every reference itself, and the agent's and the model page's start with `agent-` and `run-`.
4. On the first page only, the summary for the range, the allowance, and what each given-back generation
   in the range cost.

A read that fails leaves its part out and the rest shows. The jobs list is the one part the page can't do
without.

## 4. States

| State | What the person sees |
| --- | --- |
| Loading | The page's frame at its final size, with quiet placeholders where the figures and rows go, so nothing shifts |
| Nothing yet | "No usage yet" and "Each picture, video and message you make is listed here with what it cost." |
| Nothing in this range | The totals at zero and "Nothing in the last 7 days." with the range picker still there |
| The engine can't be reached | "Usage didn't load." with Try again. Never a zero, and never sample data |
| The summary or the allowance failed, the list loaded | The list, with a line in place of the totals that they couldn't be read just now |
| A cost that isn't final | "Pending" on the row, and under the total "3 jobs are still settling, so this can rise." |
| Show more failed | The rows already there stay, with "Couldn't load more." and Try again |

In development each screen keeps its badge that says whether `getUsage` was live or mocked.

## 5. The native apps

Both read `get_usage`. The operation's output changes first, then `corepack pnpm mobile:generate`. iOS
first, then Android from the same spec. Each gets the range picker, the totals, by day, by kind and the
list with Show more, with the same words and states as the web. Fixtures are captured again from a
mock-only instance. Screenshots in dark and light go in `docs/screenshots/mobile/`, and the decisions go
in `docs/design-proposals.md`.

## 6. Tests

- The live read over a stand-in engine. Paging and the range's edge, a job the projections missed, a
  pending cost, an unpaid failure, an `uncertain` job before and after it settles, a given-back failure,
  a session job the engine calls delivered that the instance knows failed, a job whose record is gone.
- The labels from a key, from chat and from the model page.
- Credits from fees, with fractions.
- A failed summary or allowance with a good list, and a failed list.
- No builder key on the network answers empty and never the mock.
- `MOCK_ONLY` answers the mock in the same shape.
- The token. A stand-in that refuses anything but the person's key, so a reader or admin token is never
  sent for a person's own usage.
- The operation's input and output, the web page's states, and the Usage tests on both phones.
- The operator's `getUserUsage` with the reader token only.

## 7. Slices

One pull request each. None is merged without asking, since a merge deploys to the live instance.

1. **`feat(api): read a person's usage from the engine`**. The live read, the new shape on the mock, the
   operation's input, the web page on real data with the range, totals, by kind, the list, Show more and
   every state. Tests, screenshots in dark, light and mobile width, and the docs (`data-sources.md`,
   `ui-actions.md`, `engine-requests.md`). After it merges, the check in U16.
2. **`feat(app): show usage by day`**. The per-day reads and the chart on the web.
3. **`feat(ios): show real usage`** and then **`feat(android): show real usage`**.
4. **`fix(console): read a person's usage from the engine`**. U14.

## 8. For the engine and the ledger

To be added to `docs/engine-requests.md` in slice 1. Nothing here is worked around by touching the engine.

- Q1 gets its answer for Batteries. Usage is read through the engine.
- R4 grows. Cost on each row of `GET /v1/jobs`, and a filter by time, so a page is one call and not up to 26.
- New. Totals by day on `GET /v1/costs/summary` (a `bucket=day` with a time zone), and a job count beside
  each app's fees.
- New, for Josh. A person can't read what was added to their allocation or when. The entries behind
  `granted` (the first allotment, top-ups, give-backs with their `operation_ref`) would let the page list
  credits added and tie a give-back to its job without the instance's own record.
- R10 stands. A reference on a job for the key or member that started it would make totals by key
  possible and keep the label after a generation's record is gone.
- A note, not a request. If an operator sets `LPB_RETENTION_JOBS_DAYS` below 30, older jobs leave the list
  while the all-time figure stays right.

## 9. What this does not do

- The plan page. It reads sample plans on live for the same reason usage did, and it crashes on purchase.
  It waits for a provider with plans.
- Purchasing, packs or any record of money in the instance's database.
- Usage by member or by key in a workspace.
- Totals by API key, a CSV export, or ranges longer than 30 days.
- The retail markup. The page shows what left the balance, which is wholesale today.
- Preferences and characters, which still run on sample data.

## Built so far

Nothing yet.
