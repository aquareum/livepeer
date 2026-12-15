# Hosting for yourself, not for customers

A plan, not built. Written on 14 December 2026 from a conversation with the project owner, who asked three
things: what a self-hoster wants when they only need the API and MCP server for their own team, which
console pages stop mattering to them, and whether "operator" is the right word for that console.

Section 3 lists the decisions that are the project owner's. Each has a recommendation. The rest of the plan
assumes the recommendations.

It follows `docs/developer-only-instance.md`, whose section 7 ends by saying that Pricing and Billing "have
little to say" on such an instance and that an instance key is "a plan of its own". This is that plan.

## 1. The idea

Selling access is four things at once, and the console today assumes all four:

1. **A price that differs from the cost.** Markup, credits, plans.
2. **Money collected from users.** A processor, payments, refunds, tax.
3. **Strangers with accounts.** Open sign-up, abuse, moderation, support.
4. **Two sets of people.** Those who run the instance and those who use it, so a back office apart from
   the product.

Someone hosting for themselves or their team has none of the four. They pay the network its cost, they know
everyone who signs in, and the people who use the instance are the people who run it. What they need is
short: connect the engine, fund it, make keys, see usage and jobs when a call fails, invite a teammate, and
cap what a person or a key may spend.

There are three cases, and one question tells them apart: **do people outside your team get accounts on
this instance?**

| Case | Outside accounts | Sign-up | Prices and customer payments here |
| --- | --- | --- | --- |
| Own use: you or your team | No | Closed or by invitation | No |
| Behind your own product: your backend calls the API, your users sign up and pay in your product | No | Closed or by invitation | No |
| Selling access: to the app, the API or the MCP server | Yes | Open or by invitation | Yes |

"Do you charge for access?" is the wrong question, because a company behind its own product would answer
yes and get pricing pages it has no use for. It charges, but not here.

Whether the app is on is a separate matter. Someone selling API access to developers has no app and still
has customers who need accounts, keys and a bill. So the choice cannot be read from the surfaces.

**Two money flows.** Only one of them goes away:

| | What it is | Who has it |
| --- | --- | --- |
| Payable | What you pay the network | Every instance |
| Receivable | What you collect from your users | Only an instance that sells access |

The console's Billing page today is the receivable side. The payable side is Grants, with spend on Costs.
For someone behind their own product the payable side matters more than for anyone: it is their cost of
goods, and their product stops when it runs out.

## 2. What is true today

Read on `main` at `9a691da`. Nothing was run against an engine for this plan.

### 2.1 The config and setup

- `instance.config.json` has `surfaces`, `auth.signUp` (`open`, `invite`, `closed`), `pricing.markup` and
  `pricing.creditsPerUsd`. Nothing says who the instance is for.
- Two presets ship. `full` has sign-up open. `headless` has the app off and sign-up closed, and still sets a
  markup of 1.3 and 100 credits to the dollar.

### 2.2 The console

Fifteen pages in four groups (`packages/operator-console/src/shell/console-shell.tsx`), under a badge that
reads "Operator":

| Group | Pages |
| --- | --- |
| Operate | Overview, Users, Workspaces, Jobs, Reports |
| Money | Pricing and plans, Billing, Costs, Grants |
| Network | Capabilities, Compute |
| Instance | Settings, Team, Keys, System |

- Pricing and plans is "How network cost becomes what your users pay."
- Billing is "Collecting money from your users: the processor, payments, refunds and tax." It is simulated;
  who collects payment is open question Q2.
- Costs is "What jobs earned against what the network was paid for them", and the Overview is "what it
  earned and what the network charged". Revenue is the network cost at each capability's markup.
- Users lists "Everyone who signs in to this instance: their budget, what they've spent and their plan."
  Team lists "The people who run this instance". On a solo instance each has one row, the same person.
- Grants is the instance's pool of funding and each person's budget out of it.

### 2.3 A person's pages

- Developers has Overview, Keys, Models, Playground and Examples. Usage and "Plan and credits" are tabs of
  Settings. Plan and credits offers plans and a sheet for buying credits.
- A person can read their recent jobs inside `get_usage`. There is no operation that lists a person's own
  jobs, and only the console's Jobs page shows why a job failed.

### 2.4 Keys

From `docs/developer-only-instance.md`, section 7, and `docs/api-keys.md`:

- Every API key is a person's. It spends that person's allocation, and every job it runs is recorded as
  that person's.
- It is held to a person's limits: four jobs in flight and 120 requests a minute.
- Deleting or suspending the person stops whatever backend uses their key.

### 2.5 Paying the network

From `docs/research/payment-providers.md`, on Clearinghouse Batteries, the provider connected today:

- Funding a grant is bookkeeping. An owner types a number and nothing is collected from anyone.
- Real money enters separately, as ETH put into the signer wallet's TicketBroker deposit and reserve.
- The clearinghouse keeps balances, escrow snapshots and settlements. It has no invoices, and it does not
  give out individual ledger transactions, only balances.

So the instance can show what is left and what was spent. It cannot yet show a record of money paid in.

## 3. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| H1 | How is the choice stored? | One config value, `audience`, either `team` or `customers`. `team` covers one person, a company's staff, and a company whose backend calls the API. A config without the value is `customers`, so every instance running today behaves as it does now. |
| H2 | Where is it chosen? | `./livepeer setup` asks "Do people outside your team get accounts on this instance?", and takes `--audience team` or `--audience customers` to skip the question. A new `headless` instance starts as `team` and a new `full` one as `customers`, which is what each preset's sign-up already implies. It can be changed later on the console's Settings page, in a row above the surfaces. |
| H3 | Who may sign up to a `team` instance? | The team and people they invite. `team` with sign-up `open` is refused by the config check and by setup, because anyone who signed in would spend the owner's money. An instance open to the public is `customers`, even at a markup of 1. |
| H4 | What does `team` do to prices? | Jobs cost what the network charges. `pricing.markup` stays in the config and is not applied, so switching to `customers` brings it back. |
| H5 | Which pages are not served on a `team` instance? | Pricing and plans, Billing (H7) and Workspaces. Reports is left as it is: it is about what people make, not about selling. |
| H6 | Which figures go? | Revenue and margin on the Overview and Costs, a person's plan on Users, and the retail price on Capabilities. The pages stay. |
| H7 | What are the two money pages called? | "Funding" for the payable side, on every instance: what the instance has left, adding more, what each person or key may spend, and a low-balance warning. It takes over from Grants, which is the engine's word. "Billing" keeps its name and its content, collecting from users, and is served only on a `customers` instance. A `team` instance has no Billing page. An earlier draft called the two "Billing" and "Customer billing"; two pages sharing a word was worse than either name, and on the provider connected today nobody sends the owner a bill, so "Billing" would promise a statement the page cannot show. |
| H8 | What can Funding show of money actually paid to the network? | Only what the provider gives. On Clearinghouse Batteries that is the escrow balance and settlements, if the engine passes them on (Q47). Until then the page shows balances and says in one line where the money itself is paid in. No invoice is invented. |
| H9 | Credits or dollars on a `team` instance? | Dollars. A credit is a retail unit and an instance run at cost has no use for the conversion. It touches every place a balance or a price is shown, so it is a slice of its own, late. Until then people see credits at a markup of 1. |
| H10 | What does a person see in place of "Plan and credits"? | "Budget": what they have been given, what they have used, and who to ask for more. No plans and nothing to buy. |
| H11 | Users and Team are two lists of the same people. | On a `team` instance, one page, "Team", with one role column: the roles the Team page has today, and "none" for someone who uses the instance without helping to run it. A `customers` instance keeps Users for customers and Team for staff. |
| H12 | Keys, Jobs, Costs and the Overview each exist twice, once as a person's own and once as the console's. | On a `team` instance, one page for each, with a "Mine / Everyone" filter shown to those who run the instance. For a solo owner the two are the same list. This needs an operation for a person's own jobs (section 5). A `customers` instance keeps both sets, from the same views. |
| H13 | How many consoles does a `team` instance have? | One. The pages for running it are a section called "Admin" in the frame the instance already has, as Developers and Settings are sections: Team, Funding, Capabilities and Instance. Instance holds today's Settings, with Compute and System as sections inside it, since they are for diagnosis and not for every day. A separate console is for an instance with customers to manage. |
| H14 | Is "operator" the right word? | No. The console is "the admin" on every instance: the badge, the navigation's label, page copy, the CLI's output and the docs. Three reasons. An operator runs a service for someone else, and a developer with a key does not think of themselves as one. On this network an operator is whoever runs GPUs, and the Privacy page already has to tell the two apart. And "admin" reads correctly for one person, a team of five and a company with customers. |
| H15 | Does the address change with the name? | Yes. `/operator` becomes `/admin`, and the old address is sent to the new one. The address bar is the one place an owner would still read the old word. The `operator` role, `packages/operator-console` and the `operator_*` operations keep their names: they are not shown to anyone, and renaming operations would break the phone apps. |
| H16 | A backend's key is a person's and dies with the person. | Add a key that belongs to the instance. Made on the Keys page by those who run the instance, with its own budget out of the grant and limits of its own, set when it is made. Removing or suspending whoever made it changes nothing. It needs an engine actor with no person behind it (Q48). |
| H17 | A company behind its own product cannot tell its users apart. | Every operation that runs a job takes an optional `end_user`, the caller's own id for whoever the job is for. Usage and Jobs can be filtered and summed by it, so the company can see what each of its users costs. The instance keeps the id beside the job in its own database until the engine records it (R10, open). A spending limit for each end user comes after, in its own plan. |
| H18 | Does the choice change guards or credentials? | No. A page that is not served answers not found, as a switched-off surface does. Nothing is deleted, and switching back restores every page with its data. Who may open the admin and which token each call uses are untouched. |
| H19 | An instance used by its own team and also sold to others. | It is `customers`. It needs everything in that column, and the people who run it are users as well. |

## 4. What each audience gets

| | `team` | `customers` |
| --- | --- | --- |
| Markup | Not applied | Applied |
| Pricing and plans | Not served | Served |
| Billing (collecting from users) | Not served | Served |
| Funding (what you pay the network) | Served | Served |
| Revenue, margin, plans, retail prices | Not shown | Shown |
| A person's money page | Budget | Plan and credits |
| Sign-up | Closed or by invitation | Any |
| The people pages | Team | Users and Team |
| Keys, Jobs, Costs, Overview | One page each, with a filter | A person's own, and the admin's |
| Workspaces | Not served | Served |
| The admin | A section of the one console | A console of its own |
| Instance keys, `end_user` | Yes | Yes |

On a `team` instance with the app off, the sidebar is Home, Keys, Models, Playground, Examples, Usage and
Jobs, and then Admin for those who run it.

## 5. How it is built

**The config.** `audience` joins the schema in `packages/config`, with the rule in H3. One function there
answers what an audience serves, as `surfaces.ts` answers for surfaces, and every check asks it. Nothing
else reads `audience`.

**Serving.** `surfacePathServed` (`apps/web/lib/surfaces.ts`) gains the audience. The admin's navigation and
a person's Settings tabs are built from the same answer, so a page that is not served is not linked either.

**Prices.** The markup reaches the API client from the host (`apps/web/lib/api.ts`,
`apps/web/lib/operator/client.ts`) and is used in more than one module there. The host hands a `team`
instance a markup of 1, so no module needs to know the audience. Slice 3 starts by listing every place the
markup is read, to confirm none takes it from the config another way. The views are told which figures to
show. The API functions behind them do not change.

**Funding.** The Grants view under its new name, over the functions it already uses: the grant's balance,
allocations and funding a grant. Spend stays on Costs. No new provider call until Q47 is answered. The
low-balance warning is a threshold in the config, shown on Funding, on Home and by `./livepeer doctor`.

**One page, two scopes.** Each of Keys, Jobs, Usage and Home is one view told whose data to show. The filter
calls the admin's existing API functions, which still check the role and still use the reader or admin
token, so nothing new is reachable by someone who only uses the instance.

**A person's own jobs.** A new operation in `apps/web/lib/public-api/operations.ts` with a function in the
API client behind it, called with the person's own builder key. If the engine's endpoint falls short for a
builder key, the function is mocked in the engine's shape and the gap written up in
`docs/engine-requests.md`.

**The frame.** On a `team` instance the admin's layout mounts the frame the instance already has and shows
the Admin section's pages as tabs. It keeps everything else it does: the role check, the new-phone notice
and a change waiting on a fresh sign-in. `packages/user-app` does not import `packages/operator-console`;
the host tells the frame whether to show the entry.

**The name.** The route folder moves to `apps/web/app/admin`, with `/operator` and everything under it sent
to the same path under `/admin`. `homePath`, the guards and every link follow. Copy is changed where a
person reads it.

**Instance keys.** A key row with no person, an actor and an allocation made for it with the admin token,
and its own limits beside it. `authenticate` (`apps/web/lib/public-api/auth.ts`) gives such a key a client
with that actor's engine key. Operations that need a signed-in person still refuse it.

**`end_user`.** An optional field on the operations that run a job, kept in the instance's database against
the job's id, and a filter on the usage and jobs operations. No personal data is asked for: the field is
the caller's own id and the docs say to send nothing else.

**The public API.** `get_instance` gains `audience`. The operations for plans, credit packs and buying
credits refuse on a `team` instance with a sentence that says why. Every change to an operation means
`corepack pnpm mobile:generate`; the phone apps ignore the new fields for now.

`docs/ui-actions.md`, `docs/data-sources.md`, `docs/route-map.md` and `docs/architecture.md` are brought up
to date in the slice that changes what they describe.

## 6. Tests

Everything runs against mocks. Nothing here needs a paid job.

- The config: `audience` is optional and means `customers` when absent; `team` with open sign-up is refused;
  both presets validate with either audience.
- What an audience serves: one table-driven test over every admin page and Settings tab.
- `surfacePathServed` and `homePath` for the app on and off under each audience.
- The markup is not applied on a `team` instance and is applied again after switching back.
- Each page with a filter: someone who only uses the instance is offered no filter, and asking for
  everyone's data is refused for them by the API function, not only hidden.
- A person's own jobs: only theirs are listed, with their own key.
- `/operator` and anything under it is sent to the same page under `/admin`.
- An instance key: it runs a job as its own actor, it still works after the person who made it is suspended,
  and it is refused by the operations that need a person.
- `end_user`: kept with the job, and usage summed by it.
- The public API: the refused operations, and `get_instance`.
- `setup --audience`, the question when the flag is absent, and the refusal.

## 7. Slices

1. The name: "admin" in the interface, the CLI and the docs, and `/admin` with the old address sent to it
   (H14, H15). It stands alone and helps every instance.
2. The config value, its rule, `setup`, `doctor`, the Settings row and `get_instance` (H1 to H3). Nothing
   else changes yet.
3. Prices at cost: the markup, the pages not served, the figures dropped, and Budget (H4 to H6, H10).
4. Funding in place of Grants, with the low-balance warning (H7, H8).
5. Team, in place of Users and Team on a `team` instance (H11).
6. A person's own jobs, then the filter on Keys, Jobs, Usage and Home (H12).
7. One console on a `team` instance, with the Admin section (H13). Phone width with it.
8. Instance keys (H16), once Q48 is answered.
9. `end_user` on jobs, usage and the jobs list (H17).
10. Dollars on a `team` instance (H9).
11. README: the presets table becomes the three cases in section 1. Screenshots in dark and light and at
    phone width, and the design decisions log.

Slices 1 and 2 come first. Slices 3 to 6, 8 and 9 each stand alone after them.

## 8. What this does not do

- It sets no spending limit for an end user and adds no page that lists them. That follows slice 9, in a
  plan of its own.
- It does not connect a card processor or settle who collects from users (Q2). Billing stays
  simulated.
- It invents no invoice or payment record for the payable side beyond what the provider gives (Q47).
- It does not rename the `operator` role, the packages or the `operator_*` operations.
- It does not change the native apps, beyond the fields they can read.
- It keeps nothing like Workspaces on a `team` instance. A team that wants production and staging apart
  uses separate keys. If that proves too little, it is a later piece of work.
