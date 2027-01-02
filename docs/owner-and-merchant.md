# Owner or merchant: who pays for what an instance runs

Built for the web on 15 December 2026 on sample data, except what section 10 lists. Written on 14 December 2026 from a conversation with the project owner, who asked three
things: what a self-hoster wants when they only need the API and MCP server for their own team, which
console pages stop mattering to them, and whether "operator" is the right word for that console.

Reworked the same day around PymtHouse's two billing modes, `owner_rollup` and `merchant`, and its model of
customers made by a backend under the owner's own id. The owner chose that language, and John, who builds
PymtHouse, has offered to work with him on building that functionality in this project (H20). Earlier drafts
called the choice `audience` with the values `team` and `customers`. The owner also decided that day that
balances stay in the clearinghouse (H18).

Reworked once more that day so that the mode says only who pays. Where accounts are held is a separate
matter, which leaves room for an owner whose users sign up in their own app and are billed by the instance
(H22). Tracking a customer's spend without giving them a budget (H23) and a label on a job (H24) came from
asking what a product such as Daydream or Frameworks would need.

On 15 December 2026 the owner retired one use case, a hosted developer portal for someone reselling API
access (H25). After that the console is only ever for the people who run an instance, and customers sign
in to the app or to the owner's own product.

The same day the owner adopted two things from Shopify, checked against its help pages: the admin is the
product and the app is a channel added to it (section 1, H13), and its names for money, Billing, Payments
and Finance (H7).

On 16 December 2026 the owner asked whether two modes are confusing. Section 12 proposes making selling
something an instance turns on, in place of a choice between two modes. **It is a proposal: nothing in it is decided or built.**

Section 3 lists the decisions that are the project owner's. Each has a recommendation. The rest of the plan
assumes the recommendations.

It follows `docs/developer-only-instance.md`, whose section 7 ends by saying that Pricing and Billing "have
little to say" on such an instance and that an instance key is "a plan of its own". This is that plan.

## 1. The idea

Selling access through an instance is four things at once, and the console today assumes all four:

1. **A price that differs from the cost.** Markup, credits, plans.
2. **Money collected from users.** A processor, payments, refunds, tax.
3. **Strangers with accounts.** Open sign-up, abuse, moderation, support.
4. **Two sets of people.** Those who run the instance and those who use it, so a back office apart from
   the product.

Someone hosting for themselves, their team or their own product's backend has none of the four on the
instance. They pay the network its cost and know everyone who signs in. What they need is short: connect
the engine, fund it, make keys, see usage and jobs when a call fails, invite a teammate, and cap what a
person, a key or one of their product's users may spend.

So there are two modes, named as PymtHouse names them. The mode says who pays, and nothing else:

| | `owner` | `merchant` |
| --- | --- | --- |
| Who pays for usage | The instance's owner, for all of it | The people who use it, through the instance |
| Who sets prices and collects | Nobody here. If the owner sells something, it is in their own product | The instance |
| What a job costs | What the network charges | That, at the owner's markup |

**Where accounts are held is a second question**, and it does not follow from the first. People can have
accounts on the instance, or the owner's backend can make them as customers under its own id, as a business
does with a payment processor. PymtHouse documents the second for this network in both of its modes (2.6).
That leaves four use cases:

| # | Who | Mode | App | Their customers sign in to |
| --- | --- | --- | --- | --- |
| 1 | A developer or a team using the API and MCP server themselves | `owner` | Off, or on for their own use | Nobody outside the team |
| 2 | A product company with its own app, such as Daydream or Frameworks | `owner` | Off | Their own app |
| 3 | Someone launching a studio under their own brand | `merchant` | On | The app |
| 4 | A company with its own app that wants the instance to price usage and bill its users (H22) | `merchant` | Off | Their own app |

So customers sign in to one of two places, the app or the owner's own product, and never to the console.
The console is for the people who run the instance. A fifth case was retired (H25): someone reselling API
access with no site of their own, whose customers would sign in to a hosted developer console.

| | Who holds the accounts | Where the owner sees them |
| --- | --- | --- |
| People with accounts on the instance | This instance | Team on an `owner` instance, Customers on a `merchant` one |
| Customers made by the owner's backend | The owner's product | Customers, by the owner's id for each |

**The admin is the product, and the app is a channel.** This is Shopify's framing: its admin is where a
business is run, and its online store is one sales channel, which its help pages call an optional extension
to the admin. Here the admin is what every instance has: keys, models, the playground, usage, jobs,
customers, billing and settings. The app, with Chat, Studio, Characters and Library, is a channel: one way
of reaching what the instance can do, switched on or off in Settings, and absent for the owner who builds
their own. The owner's own product, calling the API, is another channel. So the admin is designed first and
is complete without the app.

**Two money flows.** Only one of them depends on the mode:

| | What it is | Who has it |
| --- | --- | --- |
| Payable | What you pay the network | Every instance |
| Receivable | What you collect from your users | Only a `merchant` instance |

The console's Billing page today is the receivable side. The payable side is Grants, with spend on Costs.
H7 renames both, as Shopify names them.
For an owner behind their own product the payable side matters more than for anyone: it is their cost of
goods, and their product stops when it runs out.

## 2. What is true today

Read on `main` at `9a691da`. Nothing was run against an engine or a PymtHouse account for this plan.

### 2.1 The config and setup

- `instance.config.json` has `surfaces`, `auth.signUp` (`open`, `invite`, `closed`), `payments.provider`,
  `pricing.markup` and `pricing.creditsPerUsd`. Nothing says who pays.
- Two presets ship. `full` has sign-up open. `headless` has the app off and sign-up closed, and still sets a
  markup of 1.3 and 100 credits to the dollar.
- `./livepeer setup` asks nothing. It is driven by flags (`--preset`, `--sign-up`), so that a script or an
  agent can run it.

### 2.2 The console

Fifteen pages in four groups (`packages/console/src/shell/console-shell.tsx`), under a badge that
reads "Operator":

| Group | Pages |
| --- | --- |
| Operate | Overview, Users, Workspaces, Jobs, Reports |
| Money | Pricing and plans, Billing, Costs, Grants |
| Network | Capabilities, Compute |
| Instance | Settings, Team, Keys, System |

- Pricing and plans is "How network cost becomes what your users pay."
- Billing is "Collecting money from your users: the processor, payments, refunds and tax." Its panels are
  the payment processor, tax and currency, failed payments, and payments and invoices with a refund on
  each. It is simulated; who collects payment is open question Q2.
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
  that person's. So an owner's backend cannot tell its own users apart.
- It is held to a person's limits: four jobs in flight and 120 requests a minute.
- Deleting or suspending the person stops whatever backend uses their key.
- A key is made only on the web, by a signed-in person. No operation makes one.

### 2.5 Paying the network

From `docs/research/payment-providers.md`, on Clearinghouse Batteries, the provider connected today:

- Funding a grant is bookkeeping. An owner types a number and nothing is collected from anyone.
- Real money enters separately, as ETH put into the signer wallet's TicketBroker deposit and reserve.
- The clearinghouse keeps balances, escrow snapshots and settlements. It has no invoices, and it does not
  give out individual ledger transactions, only balances.
- It has no users. The nearest thing is an allocation's free-text beneficiary.

So the instance can show what is left and what was spent. It cannot yet show a record of money paid in.

### 2.6 What PymtHouse documents

From `docs/research/payment-providers.md`, section 3, read from PymtHouse's public docs on 17 November 2026.
None of it has been checked against a live account, and PymtHouse is not connected to the engine in any
code we could read.

- **Two billing modes.** `owner_rollup`: the app's owner pays for all of the app's usage. `merchant`: end
  users pay, through the owner's Stripe Connect account.
- **The docs define the two modes only by who pays**, in a line each. Users made by a backend are documented
  without reference to the mode, so the two appear to be independent there too, but no page says so
  outright (Q49). For `merchant` the docs list a checkout call and a hosted invoice page for a user; the
  checkout call takes a dashboard session, not a backend's credentials. Sign-in by browser is an optional
  extra client, and white-label login is claimed on the homepage and not documented.
- The client-model page uses "billing mode" in a second sense: whether usage is attributed to each user or
  only to the app. How that relates to `owner_rollup` and `merchant` is not stated.
- **The owner's side.** A wallet with a top-up through a checkout page and a list of invoices, and a spend
  state that is one of `active`, `overage`, `at_risk` or `blocked`, with a reason and a next action.
- **Users made by a backend.** An upsert under the owner's `externalUserId`, with an optional email and a
  status of `active` or `inactive`.
- **Keys for each user**, made by the backend and shown once.
- **An allowance for each user**: a balance, what was consumed, and additive top-ups.
- **Usage by user**, and by pipeline and model.
- **A machine client** for the owner's backend, apart from any person.
- It is hosted, and takes a platform fee on top of the network fee. The docs' example is 10 per cent; the
  real rate is not stated.
- Its repository is public and has no licence set.

## 3. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| H1 | How is the choice stored? | One config value, `payments.mode`, either `owner` or `merchant`, beside `payments.provider`. They are PymtHouse's two billing modes; its `owner_rollup` is shortened to `owner` here, and a provider maps the value to its own. It says who pays and nothing about where accounts are held. A config without it is read from the app's switch: `merchant` with the app on, which is how such an instance behaves today, and `owner` with it off. That second half changes one thing for an instance running today without the app: its markup stops being applied, so its people's jobs cost what the network charges. |
| H2 | Where is it chosen? | `./livepeer setup --mode owner` or `--mode merchant`. Run in a terminal without the flag, setup asks its one question (section 4). Run by a script, it takes the preset's answer and says so in a line: a new `headless` instance is `owner` and a new `full` one is `merchant`, which is what each preset's sign-up already implies. It can be changed later on the admin's Settings page, in a row above the surfaces. |
| H3 | Which combinations are refused? | Two, and both are about sign-up. `owner` with sign-up `open`, because anyone who signed in would spend the owner's money; an `owner` instance is for the owner and people they invite. And the app off with sign-up `open`, in either mode, because with no app there is nothing for a stranger to sign in to: that is the retired portal (H25). `merchant` with the app off and sign-up closed or by invitation is use case 4 and is allowed (H22). Setup refuses both for a new instance and says why. For an instance already running, see H25. |
| H4 | What does `owner` do to prices? | Jobs cost what the network charges. `pricing.markup` stays in the config and is not applied, so switching to `merchant` brings it back. |
| H5 | Which pages are not served on an `owner` instance? | Pricing and plans, Payments and Finance (H7), and Workspaces. **Changed for Workspaces on 25 December 2026: an `owner` instance will have them, starting with one that everyone shares (`docs/workspaces.md`, section 10). Not built.** Reports is left as it is: it is about what people make, not about selling. |
| H6 | Which figures go? | Revenue and margin on the Overview and Costs, a person's plan on today's Users page, and the retail price on Capabilities. The pages stay. |
| H7 | What are the money pages called? | **Decided by the owner on 15 December 2026: as Shopify names them.** **Billing** is what you pay for the service, which here is the network: on every instance, in Settings. It takes over from Grants, which is the engine's word. **Payments** is how you accept your customers' money: the processor, tax and currency. It is in Settings, on a `merchant` instance only. Shopify's label for it is "Payment providers". **Finance** is what you earned and what you spent in one place: revenue against network cost, payments received, invoices, refunds and failed payments. It is in the sidebar, on a `merchant` instance only, and takes over from Costs and from the lists on today's Billing page. So today's Billing page is divided between Payments and Finance, and its name goes to the other side. Two earlier namings are set aside: "Billing" and "Customer billing", and "Funding" and "Billing". |
| H8 | What does Billing show? | It is shaped on PymtHouse's owner wallet and spend state: what is left, adding more, a state of active, at risk or blocked with the reason and what to do next, and what each person, key or customer may spend. Bills and payments in are shown only where the provider gives them. On Clearinghouse Batteries that is the escrow balance and settlements, if the engine passes them on (Q47); until then the page says in one line where the money itself is paid in. No bill is invented. |
| H9 | Credits or dollars on an `owner` instance? | Dollars. A credit is a retail unit and an instance run at cost has no use for the conversion. It touches every place a balance or a price is shown, so it is a slice of its own, late. Until then people see credits at a markup of 1. |
| H9a | And on a `merchant` instance? | **Decided by the owner on 1 January 2027:** dollars too. The owner may choose credits for their customers, under “What customers see” in Settings, Selling (`pricing.showCredits`), and how many make a dollar (`pricing.creditsPerUsd`, 100 to begin with). Change that in Settings, not in the config file, once people have limits: only Settings keeps what is saved in credits worth the same. The console and the company's own workspace stay in dollars. |
| H10 | What does a person see in place of "Plan and credits"? | "Budget": what they have been given, what they have used, and who to ask for more. No plans and nothing to buy. |
| H11 | Users, Team and Customers would be three lists of people. | Two pages on every instance, named for what the people are to the owner. **Team** is the people who belong to the instance: those who run it, and on an `owner` instance everyone invited to use it, with one role column that has "none" for someone who only uses it. **Customers** is the people the owner serves. On a `merchant` instance that is today's Users page under a new name, and it lists those who signed up on the instance and those the owner's backend made, in one list, with a column that says whether each can sign in. On an `owner` instance it lists only those the backend made, since nobody else is a customer there. A payment processor does the same: a customer is one thing however it was made. There is no Users page. |
| H12 | Keys, Jobs, Costs and the Overview each exist twice, once as a person's own and once as the admin's. | In the admin, one page for each on every instance, with a "Mine / Everyone" filter shown to those who run the instance, and Costs folded into Usage. Keys is a tab of the API view (H26) and carries its filter there. For a solo owner the two are the same list. This needs an operation for a person's own jobs (section 6). On a `merchant` instance revenue against cost is in Finance (H7), and Usage keeps to what was used. Where customers have the app, they see their own keys and usage there, from the same views with no filter. |
| H13 | How many shells does an instance have, and how is the admin laid out? | **Decided by the owner on 15 December 2026: as in Shopify, the app is always kept apart from the admin, even on an instance with no customers.** The admin is the product and is the same on every instance, whether the app is on or off, with the pages for selling added on a `merchant` one. The app, when its channel is on, is a shell of its own with a link to the admin. So the app's switch decides the number of shells: one with it off, two with it on, in either mode. **On an `owner` instance** the app has Chat, Studio, Characters and Library, and the link stands where Developers is today; the API view (H26) is in the admin. **On a `merchant` instance** the app has the API view as a section too, because customers sign in to the app and never to the admin, and they have one account and one balance. **The admin's sidebar follows Shopify's**, with what is used daily in the list and what is set up once under Settings at its foot. On every instance: Home, API, Usage, Jobs and Customers, then Settings, which holds General, Team, Billing and System, with Compute inside System. A `merchant` instance adds Pricing and plans and Finance to the list and Payments under Settings, and Workspaces where the app is on. An earlier draft kept a different list for a `merchant` instance with the app, with Overview for Home and no API view, which would have sent staff into the customers' app to make a key or try a model. Customers and Settings are shown only to those with a role, and Reports is in the list where shared characters are on. A person's own profile and preferences stay in the account menu of whichever shell they are in. Earlier drafts had the admin's pages behind one entry called "Admin"; with the admin as the product, an entry of that name inside it says nothing. Set aside: one shell on an `owner` instance with the app on, which the owner chose for a time that day because nobody there is a customer. One rule for every instance, and a studio that is the same thing whoever it is for, were judged worth a second place to sign in to. Also set aside: a console that customers of a `merchant` instance without the app signed in to (H25). The app and the admin of an `owner` instance are built from one shell component today (`packages/user-app/src/shell`); that is an implementation detail and does not make them one place. |
| H14 | Is "operator" the right word? | No. The console is "the admin" on every instance: the badge, the navigation's label, page copy, the CLI's output and the docs. Three reasons. An operator runs a service for someone else, and a developer with a key does not think of themselves as one. On this network an operator is whoever runs GPUs, and the Privacy page already has to tell the two apart. And "admin" reads correctly for one person, a team of five and a merchant with customers. |
| H15 | Does the address change with the name? | Yes. `/operator` becomes `/admin`, and the old address is sent to the new one. The address bar is the one place an owner would still read the old word. The `operator` role, `packages/console` and the `operator_*` operations keep their names: they are not shown to anyone, and renaming operations would break the phone apps. |
| H16 | A backend's key is a person's and dies with the person. | Add a key that belongs to the instance, as PymtHouse gives a backend its own machine client. Made on the Keys page by those who run the instance, with limits of its own, set when it is made. Removing or suspending whoever made it changes nothing. Only an instance key may make and manage customers (H17). |
| H17 | How does an owner whose product has its own sign-up see and manage its users? | As customers, in PymtHouse's shape, in either mode. The owner's backend makes a customer under its own id, with an optional email; runs jobs on its behalf or gives it a key; reads its usage; limits what it may spend; and sets it inactive. They are listed on the admin's Customers page (H11), with each customer's id, status, spend, limit and keys. A customer never signs in to the instance. The page appears once the instance has an instance key, so a team with no product never sees an empty list. On an `owner` instance the owner pays for a customer's usage. On a `merchant` instance without the app the customer does (H22), and until slice 13 is built the owner pays there too. |
| H18 | Where do customers and their balances live? | **Decided by the owner on 14 December 2026: balances stay in the clearinghouse.** It already holds the ledger and already decides, for each payment, whether a budget can cover it, so a second set of balances here would have to be kept in step with it. A customer with a limit is therefore an allocation out of the instance's grant, which is what a signed-in person already gets, and its balance, top-ups and spend are that allocation's. A customer with no limit has no balance at all (H23). This app adds only what the clearinghouse lacks: the record that says whose customer it is, under the owner's id, with its optional email and status. That record is reached through the provider interface, which gains a customers area beside identity, budgets, plans and usage, mocked in PymtHouse's documented shape first. Whether the engine lets the instance make an allocation with no person behind it is Q48. |
| H19 | Does the mode change guards or credentials? | No. A page that is not served answers not found, as a switched-off surface does. Nothing is deleted, and switching back restores every page with its data. Who may open the admin and which token each call uses are untouched. |
| H20 | John has offered to help build PymtHouse's functionality in this project. What is built here? | The top half that the clearinghouse lacks, as an implementation of the provider interface in a package of its own in this repo, written with John and holding to PymtHouse's documented shapes: customers under the owner's id, their keys, the owner's wallet view, and later collecting money for `merchant`. Balances and metering are not part of it (H18), which keeps to the brief's rule against a separate ledger. Two things to settle with him first (Q49): which parts come over and in what order, and the licence, since PymtHouse's repository has none set and this repo is MIT, so nothing can be copied across until that is settled. |
| H21 | An instance used by its own team and also sold to others. | It is `merchant`. It needs everything in that column, and the people who run it are users as well. |
| H22 | An owner has their own app and sign-up and wants the instance to price usage and bill their users. | **It is in the plan, by the owner's decision of 15 December 2026.** It is `merchant` with the app off, use case 4, and it is what PymtHouse's `merchant` mode is. Only the owner and people they invite sign in; customers are made by the owner's backend (H17). There is one shell, the admin, which is an `owner` instance's admin with the merchant's money pages added: Pricing and plans and Finance in the sidebar, Payments under Settings. What it adds to Customers: a customer's jobs are priced at the markup and paid from a balance of their own, so each has an allocation (H23 does not apply here); the owner's backend asks for a checkout link for a customer, to take a payment or start a plan, and for their invoices; and a payment that arrives adds to that customer's allocation. Collecting real money needs the processor, which is still open (Q2) and is part of the provider package written with John (H20). Until it is connected the checkout, invoices and payments are simulated, exactly as Payments and Finance are on a `merchant` instance with the app today, so the configuration can be set up, built against and tested before any money moves. |
| H23 | Must every customer be given a budget? | No. An app with thousands of users will not fund each one before they do anything. By default a job run for a customer is paid from the instance key's own budget and recorded against the customer's id, so the owner sees what each one cost and nothing is set aside. A customer gets an allocation of their own only when the owner sets a limit for them. The instance keeps the customer's id beside the job in its own database until the engine records it (R10, open); that is a record of who a job was for, not a balance. This is for a customer the owner pays for. A customer who pays the instance (H22) always has an allocation, since their payments have to add to something. |
| H24 | A product's customers may have users of their own. | An optional `label` on any operation that runs a job: a short string of the caller's choosing, kept with the job, which Usage and Jobs can be filtered and summed by. A platform such as Frameworks can put its customer's id in the customer and that customer's own user in the label. No hierarchy is modelled. |
| H25 | Someone reselling API access with no site of their own, whose customers sign in to a hosted developer console. | **Retired by the owner on 15 December 2026.** `docs/developer-only-instance.md` built it on 5 December, as an instance with the app off and sign-up open. No such customer could be named; anyone serious about reselling access has a site of their own, which is use case 2 or 4; and PymtHouse, whose business is people who build on this network, offers no hosted portal for it either. Retiring it is what lets the console be for the people who run the instance and no one else. An instance running that way today is not stopped: it carries on as it is, and `doctor` says the arrangement is retired and names the two ways on, turning the app on or closing sign-up. It is refused in a later release, once nobody is warned. Such a reseller can turn the app on, and their customers get Developers beside the studio. |
| H26 | The developer pages are spread across the sidebar on an instance without the app, and are tabs under one entry with it. | **Decided by the owner on 15 December 2026: one view, called "API", everywhere**, as Venice has it and as the app's Developers section already is. One sidebar entry opens Overview, Keys, Models and services, Playground and Examples as tabs. It is in the admin on every instance, for the people who run it, and on a `merchant` instance with the app it is in the app as well, for customers, where it takes the place of Developers. What is made once or read once goes behind the one entry, and the sidebar keeps what is returned to: Usage, Jobs and Customers. Home stays apart from the view's Overview: Home is the state of the instance, with what is left, spend today, recent jobs and the first-run list, and Overview is how to connect, with the API's and the MCP server's addresses, a first request and the docs. The entry is "API" and not "Developers", which says nothing where everyone is one. The app's view keeps the addresses under `/developers`, and the admin's is under `/admin/api`. Where customers have no app, `/developers` is sent to the admin's. Folding Examples into the Playground, as code for the request being made, is left for later. **Changed the same day by the owner:** connecting an agent has a page of its own, Connect, in the app and under Build in the admin (`docs/agents.md`), and the API page is for code. |
| H27 | The same things are "Models" to a developer and "Capabilities" to the admin. | **Decided by the owner on 15 December 2026: "Models and services"**, wherever a person reads it: the tab in the API view and the page's title. "Models" alone is wrong for transcoding, live delivery and the media tools, and "capabilities" is the engine's word, which a newcomer does not read as what can be called. It is written with "and", as "Pricing and plans" is. "Model" stays in the pickers in chat and the studio, where every choice is one. "Capability" stays in the API, the config file and the code, and the developer docs say once that the API calls each of these a capability. In the admin the two pages become one on every instance: the tab lists what the instance can run, and those with a role also get the switch, the defaults and the routing on each, as Keys, Jobs and Usage are treated (H12). So there is no Capabilities page. The same tab in a customers' app is the catalogue alone, and has no controls for anyone, staff included. **Changed by the owner on 16 December 2026: the name is "Models"**, everywhere a person reads it. It is the word people arrive looking for and the only one that also works for a single item. The list is grouped by type, with transcoding, live delivery and the media tools under Processing, and a sentence about one of those uses its own name (decision 255). |
| H28 | What is on Home? | The state of the instance: whether it is working, whether there is money left, and what ran lately. It is today's admin Overview without the selling figures. **For those who run the instance:** a getting-started list, engine connected, funded, first key made and first call made, which goes once all four are done; four figures, what is left to spend, spend today, jobs today with how many failed, and people or customers active in seven days; spend for each of the last 14 days; the engine, ready or not, jobs running and waiting, the last cost sync and the version; and the latest jobs. What is left to spend comes first and is the largest, with Billing's state (H8) beside it, because it is the one number that stops everything at zero. Each figure opens the page where it is acted on: Billing, Usage, and Jobs filtered to those that failed. **For a teammate with no role** it is the same page about themselves: what is left of their budget, their spend today and their own latest jobs, with the engine shown only as working or not, and nothing about the instance's balance. How to connect is not here but in the API view's Overview (H26), which "first call made" links to. On a `merchant` instance Home also keeps today's revenue and margin, with the app on or off. |

## 4. What setup asks

Replaced on 16 December 2026 by the question in 12.2.

Only in a terminal, and only when `--mode` is not given:

```
Who pays for what this instance runs?

  1. You do (owner)
     For yourself, your team, or as the backend of your own product,
     where you charge your users yourself. Jobs cost what the network charges.

  2. The people who use it (merchant)
     This instance sets prices and collects payment from them.

Choose 1 or 2:
```

- The question is the mode's own: who pays. It does not ask where people sign up, which is a separate
  setting.
- The first choice names the backend of a product outright. That owner is a business with paying users and
  would otherwise choose the second.
- The second says the instance does the pricing and collecting, which is what that owner does not want.
- Choosing 1 sets sign-up to `invite` unless `--sign-up` says otherwise. Choosing 2 leaves sign-up as the
  preset has it. With the app off, sign-up may not be `open` in either mode (H3).
- Afterwards setup prints one line, for example "mode: owner. You pay for everything this instance runs.
  Change it in the admin under Settings."

## 5. What each mode gets

| | `owner` | `merchant` |
| --- | --- | --- |
| Markup | Not applied | Applied |
| Pricing and plans | Not served | Served |
| Billing (what you pay the network) | Served | Served |
| Payments (how you accept customers' money) | Not served | Served |
| Finance (earned and spent) | Not served; spend is on Usage | Served |
| Revenue, margin, plans, retail prices | Not shown | Shown |
| A person's money page | Budget | Plan and balance, in dollars, or in credits if the owner chose them |
| Sign-up | Closed or by invitation | Any with the app; closed or by invitation without it |
| The people pages | Team, and Customers once there is an instance key | Team and Customers |
| Keys, Jobs, Usage | One page each in the admin, with a filter | The same; a customer's own are in the app |
| Workspaces | Not served today. Planned: one shared workspace to start with (`docs/workspaces.md`, section 10) | Served with the app on |
| The app | Optional, for the team's own use | Optional: on for customers who sign in, off for an owner with their own app |
| Who signs in | The owner and people they invite | With the app, customers to the app and those who run it to the admin; without it, only those who run it |
| Shells | The admin, and the app if its channel is on | The admin, and the app if its channel is on |
| The API view | In the admin | In the admin, and in the app for customers |
| Models | One page, with the switches for those who run it | The same in the admin; the catalogue alone in the app |
| Set up once | Under Settings: General, Team, Billing, System | The same, and Payments |
| Instance keys | Yes | Yes |

The admin's sidebar is Home, API, Usage, Jobs and Customers, with Settings at its foot, on every instance
and whether the app is on or off. A `merchant` instance adds Pricing and plans, Finance and, with the app
on, Workspaces. Reports is in the list wherever something can be made: in Studio, over the API or by an agent. API opens Overview, Keys, Models and
services, Playground and Examples as tabs. Someone with no role sees neither Customers nor Settings. The
app's sidebar is Chat, Studio, Characters and Library, and then a link to the admin on an `owner` instance
or API on a `merchant` one.

## 6. How it is built

**The config.** `payments.mode` joins the schema in `packages/config`, with the rule in H3. One function
there answers what a mode serves, as `surfaces.ts` answers for surfaces, and every check asks it. Nothing
else reads the mode.

**Serving.** `surfacePathServed` (`apps/web/lib/surfaces.ts`) gains the mode. The admin's navigation and a
person's Settings tabs are built from the same answer, so a page that is not served is not linked either.

**Prices.** The markup reaches the API client from the host (`apps/web/lib/api.ts`,
`apps/web/lib/operator/client.ts`) and is used in more than one module there. The host hands an `owner`
instance a markup of 1, so no module needs to know the mode. Slice 3 starts by listing every place the
markup is read, to confirm none takes it from the config another way. The views are told which figures to
show. The API functions behind them do not change.

**Billing, Payments and Finance.** Billing is the Grants view under its new name and under Settings, over
the functions it already uses: the grant's balance, allocations and funding a grant. The spend state is
worked out from the balance and a threshold in the config until a provider reports one, and is shown on
Billing, on Home and by `./livepeer doctor`. No new provider call until Q47 is answered. Payments is the
processor and the tax and currency panels of today's Billing view, under Settings. Finance is the Costs
view with the payments, invoices, refunds and failed payments of today's Billing view beside it. No API
function changes; the three are the same calls behind other pages, and the old addresses are sent to the
new ones.

**The API view.** `DEVELOPER_NAV_ITEMS` in `nav.ts`, which lists the developer pages one by one for an
instance without the app, gives way to one entry, and the tabs in
`packages/user-app/src/developers/developers-layout.tsx` are used in the admin on every instance and in the app on a `merchant` one. Usage and Jobs are entries of
their own beside it. The tab and the page are titled "Models". The admin's view is served
under `/admin/api` and the app's under `/developers`, which is sent to the admin's where customers have no
app. In the admin the view is told whether the person may change what is on and how it is routed, and
those controls call the admin's existing functions for capabilities, which still check the role. In the
app it is never told so.

**Home.** The admin's `OverviewView` (`packages/console/src/views/overview.tsx`), told which
figures to show and whose. Its chart takes one series, spend, where revenue is not shown. The
getting-started list is worked out on each load from what the instance already knows, the engine's
readiness, the grant's balance, whether any API key exists and whether any job has run, so nothing is
stored and it comes back if, say, the instance is unfunded again. A teammate's version reads their own
budget, usage and jobs with their own key.

**One page, two scopes.** Each of Keys, Jobs and Usage is one view told whose data to show. The filter
calls the admin's existing API functions, which still check the role and still use the reader or admin
token, so nothing new is reachable by someone who only uses the instance.

**A person's own jobs.** A new operation in `apps/web/lib/public-api/operations.ts` with a function in the
API client behind it, called with the person's own builder key. If the engine's endpoint falls short for a
builder key, the function is mocked in the engine's shape and the gap written up in
`docs/engine-requests.md`.

**The shells.** There is one admin shell for every instance. It starts from the shell an instance without
the app already has (`docs/developer-only-instance.md`, slice 3), and its navigation is built from what the
mode serves and the person's role, as H13 lists it. Settings shows its pages as tabs. It takes the place of
`packages/console/src/shell/console-shell.tsx`, and keeps everything that does: the role check, the
new-phone notice and a change waiting on a fresh sign-in. The operator console's views are mounted in it
unchanged but for where they sit. With the app on, the app's navigation
(`packages/user-app/src/shell/nav.ts`) ends with a link to the admin on an `owner` instance and with API on
a `merchant` one, in place of Developers. `packages/user-app` does not import `packages/console`;
the host puts the two together.

**Who may open the admin.** Today everything under `/operator` needs a role. On an `owner` instance
everyone who signs in may open `/admin`, and each page and function checks the role for what it shows, so a
teammate with no role reaches Home, API, Usage and Jobs and finds the rest not found. On a `merchant`
instance with the app, someone with no role is a customer, and all of `/admin` is not found for them, as
`/operator` is today.

**The name.** The route folder moves to `apps/web/app/admin`, with `/operator` and everything under it sent
to the same path under `/admin`. `homePath`, the guards and every link follow. Copy is changed where a
person reads it.

**Instance keys.** A key row with no person, an account made for it with the admin token, and its own
limits beside it. `authenticate` (`apps/web/lib/public-api/auth.ts`) gives such a key a client with that
account's engine key. Operations that need a signed-in person still refuse it.

**Customers.** The provider interface in `packages/api-client` gains a customers area: make or update one
by the owner's id, list them, read one, set its status, make and revoke its keys, read and top up its
allowance, and read its usage. The mock answers in PymtHouse's documented shape. Against the clearinghouse,
a customer with a limit has an allocation, and its allowance calls are the existing budget functions for
it. A customer with no limit has none: its usage is summed from the costs of the jobs recorded against its
id (H23). Only the customer's record and the id beside each job are new. Each has an API function and an operation in `apps/web/lib/public-api/operations.ts`, open to an instance key and to those who run
the instance, so the owner's backend and the Customers page go through the same functions. An operation
that runs a job takes an optional customer id when called with an instance key; a customer's own key needs
none. The same operations take an optional `label` (H24). A customer's id and a label are the owner's own,
and the docs say to send nothing personal in either.

**The public API.** `get_instance` gains the mode. The operations for plans, credit packs and buying
credits refuse on an `owner` instance with a sentence that says why. `get_account` is the exception over REST:
it answers with no plan, plans or packs, so an installed phone app shows no error. `amounts_in` says what the people
it serves are shown. Every change to an operation means
`corepack pnpm mobile:generate`. The phone apps show a budget from the mode, and dollars or credits from
`amounts_in` and `credits_per_usd`.

`docs/ui-actions.md`, `docs/data-sources.md`, `docs/route-map.md` and `docs/architecture.md` are brought up
to date in the slice that changes what they describe.

## 7. Tests

Everything runs against mocks. Nothing here needs a paid job.

- The config: `payments.mode` is optional and means `merchant` when absent; `owner` with open sign-up is
  refused; both presets validate with either mode.
- What a mode serves: one table-driven test over every admin page and Settings tab.
- `surfacePathServed` and `homePath` for the app on and off under each mode.
- The markup is not applied on an `owner` instance and is applied again after switching back.
- Each page with a filter: someone who only uses the instance is offered no filter, and asking for
  everyone's data is refused for them by the API function, not only hidden.
- A person's own jobs: only theirs are listed, with their own key.
- Home: the getting-started list shows what is not done and goes when all four are; revenue and margin are
  absent on an `owner` instance and present on a `merchant` one; someone with no role is given no balance
  for the instance by the function behind the page, not only by the view; a new instance with no jobs and no
  funding has a full page and no empty chart.
- `/operator` and anything under it is sent to the same page under `/admin`.
- The API view: the same five tabs in the admin on every instance and in a customers' app; in the admin,
  someone with no role is offered no switch, and changing one is refused for them by the API function; in
  the app nobody is offered one.
- The admin's sidebar: one table-driven test over the mode, the app on and off, and a person with and
  without a role. Customers and Settings are given only to someone with a role.
- Who may open the admin: on an `owner` instance a teammate with no role reaches Home, API, Usage and Jobs
  and nothing else; on a `merchant` instance with the app a customer finds nothing under `/admin`.
- The app's navigation ends with the link to the admin on an `owner` instance and with API on a `merchant`
  one, and has neither Customers nor Settings.
- A `merchant` instance without the app: the admin serves Pricing and plans, Finance and Payments beside an
  `owner` instance's pages, and no app. A customer made there has an allocation; a job for them is priced at
  the markup; a simulated payment adds to their allocation once for one reference; their invoices are
  listed.
- Billing is served in both modes; Payments and Finance only on a `merchant` instance; the old addresses
  for Grants, Billing and Costs are sent to the new pages.
- The config: the app off with sign-up open is refused for a new instance in either mode; `merchant` with
  the app off and sign-up closed validates; a config with no mode is `merchant`
  with the app on and `owner` with it off; an instance with the app off and sign-up open still starts, and
  `doctor` warns.
- An instance key: it runs a job as its own account, it still works after the person who made it is
  suspended, and it is refused by the operations that need a person.
- The provider interface's customers area, against the mock: making one twice under the same id makes one;
  an inactive customer's key is refused; a top-up adds once for one reference; usage is summed by customer.
- A customer with no limit: a job run for them is paid from the instance key's budget and counted in their
  usage. Setting a limit gives them an allocation, and a job past it is refused.
- A label is kept with the job, and usage is summed by it.
- A customer's page is served in both modes. The list is in the sidebar on a `merchant` instance, and is the
  Customer view of Costs on an `owner` one (12.8).
- The customer operations are refused for a person's key and for a customer's own key.
- The public API: the refused operations, and `get_instance`.
- `setup --mode`, the question in a terminal, the preset's answer without one, and the refusal.

## 8. Slices

1. The name: "admin" in the interface, the CLI and the docs, and `/admin` with the old address sent to it
   (H14, H15). It stands alone and helps every instance.
2. The config value, its two refusals, `setup` and its question, `doctor` with the warning for a retired
   arrangement, the Settings row and `get_instance` (H1 to H3, H25). Nothing else changes yet.
3. Prices at cost: the markup, the pages not served, the figures dropped, and Budget (H4 to H6, H10).
4. The money pages as Shopify names them: Billing in place of Grants, with the spend state, and on a
   `merchant` instance Payments and Finance in place of Billing and Costs (H7, H8).
5. Team in place of Users and Team on an `owner` instance, and Users renamed Customers on a `merchant` one
   (H11).
6. A person's own jobs, then the filter on Keys, Jobs and Usage (H12), and Home (H28).
7. The API view as one entry with its tabs on every instance, and "Models and services" as the name and,
   where there is one page, with the admin's controls in it (H26, H27). It stands alone.
8. One admin shell for every instance, with its sidebar as H13 lists it and Settings at its foot, in place
   of the operator console's own, and who may open it. With the app on, the app's link to the admin or its
   API entry. Phone width with each.
9. Instance keys (H16). Built as shared keys, `docs/api-keys.md` §12.
10. Customers in the provider interface, mocked in PymtHouse's shape, with the operations (H17, H18).
11. The Customers page, running a job for a customer paid from the instance key's budget, and the label
    (H23, H24).
12. A customer's limit, own keys and status, from the page and from the owner's backend.
13. A `merchant` instance without the app (H22): the admin's layout for it, a customer's jobs at the markup
    from their own allocation, and the checkout link, payments and invoices for a customer, in the provider
    interface and as operations, simulated.
14. Dollars on an `owner` instance (H9). Built on the web, then in the API, for agents and on phones
    (decisions 224 and 273).
15. README: the presets table becomes the two modes and their cases from section 1. Screenshots in dark
    and light and at phone width, and the design decisions log.

Slices 1 and 2 come first. Slices 3 to 7 each stand alone after them. Slices 10 to 12 need slice 9, and
slice 13 needs them.

The provider package written with John (H20) is a plan of its own once Q49 is answered. Slices 10 to 13 are
built against the mock and do not wait for it. Real money for slice 13 arrives with that package.

## 9. What this does not do

- It does not build the provider package of H20, or connect the hosted PymtHouse.
- It keeps no balances outside the clearinghouse (H18).
- It does not take the retired portal's code out (H25). It warns, and `docs/developer-only-instance.md`,
  the README and the runbook are brought up to date in slice 2. Taking it out follows the later refusal.
- It gives Customers only to those who run an instance. On a `merchant` instance that someone else hosts, a
  developer with an account there cannot yet keep customers of their own under it, as every account on a
  payment processor can. That is a later plan.
- It does not connect a card processor or settle who collects from users (Q2). That is the provider
  package's. Until then Payments, Finance and a customer's checkout and invoices are simulated, with the
  app on or off, and no money moves.
- It invents no invoice or payment record for the payable side beyond what the provider gives (Q47).
- It adds no plans for customers made by a backend. An owner who wants plans for them has them in their
  own product.
- It does not rename the `operator` role, the packages or the `operator_*` operations.
- It does not move the app to another repo, or make the web app a client of `/api/v1` alone as the phone
  apps are. The second would prove an owner can build their own app on the same operations and would let
  the app be deployed apart from an instance. It is a plan of its own, mostly because of sign-in across two
  origins.
- It does not change the native apps, beyond the fields they can read.
- It keeps nothing like Workspaces on an `owner` instance. A team that wants production and staging apart
  uses separate keys. If that proves too little, it is a later piece of work. (Planned since 25 December 2026, in
  `docs/workspaces.md`, section 10.)

## 10. What was built, and where it differs

Built for the web: slices 1 to 9 and 14, and the pages of 10 to 13 against the mock. In development the
Preview control switches between the four cases and between someone with a role and someone without.

Not built:

- What a backend does for itself with an instance key (slice 9 is built, as shared keys): the customer
  operations in the public API, running a job for a customer, and the label on a job.
- Checkout links and invoices for a customer (slice 13).
- The phone apps. Their generated clients have `list_jobs` and `payments_mode`, and no screen uses them.
- Screenshots in `docs/`.

Where it differs from the sections above:

- A config with no mode, the app off and sign-up open is read as `merchant`. Read as `owner`, strangers
  would have spent the owner's money.
- On a `merchant` instance with the app off and the phone apps on, people with no role can't open the admin,
  because the people who sign in on phones are customers.

## 11. The layout was changed after it was used

On 15 December 2026 the owner found the admin built from this plan harder to use than the console it replaced,
and chose to keep that console's grouped sidebar. This replaces the layout in H13, the names of the money
pages in H7, and the parts of H12, H26 and H27 that put Keys and Models and services inside the API page:

| Group | Every instance | Added on a `merchant` one |
| --- | --- | --- |
| No heading (it was Operate until 27 December 2026) | Home, Jobs, Reports | Customers, and Workspaces with the app on |
| Build | API: keys, and how to use one. Playground | |
| Money | Costs, Funding | Pricing and plans, Billing |
| Network | Models, Compute | |
| Instance | Settings, Team, System | |

**API and Playground, 15 December 2026.** The owner asked for the Build pages to be designed again from the
start. Build is two pages, API and Playground. API has the keys and, under them, how to use one; a new key
is shown inside a call that is ready to run. Playground runs any model that answers a single
request, and gives the code for it. The examples are gone, since each opened a live session and the engine
has none; they can come back when it does. On a merchant instance Build is for the merchant's own work, the
key their backend calls with and trying a model before offering it, so the list is the team's keys. A
customer's are on that customer's page. The engine's keys are on System, since nobody calls the instance
with them. The Mine and Everyone switch is gone from every page: someone who runs the instance sees
everyone's, with whose each is, and anyone else sees their own. This replaces H12's filter and the tabs in
H26. The app's API section has the same two pages and Models.

Funding is the old console's Grants page. "Grant" is the engine's word, and reads as money given to you; the
page is what you have put in to pay the network. The engine, the operations and the phone apps still say grant.

What each mode hides, who may open the admin, the app being a shell of its own and the Mine or Everyone filter
are as planned. In a customers' app the API view still has Keys and Models as tabs.

## 12. Proposal: selling is something you turn on

Written on 16 December 2026. The owner approved the wording and the setup question that day, and both are built
(12.8). The rest is not decided. Where it differs from a section above, that section stands until the owner decides.

### 12.1 Why

Both use cases belong in one product: engine, keys, jobs, costs and the team are the same in each, and selling
adds pricing, billing and margin. What confuses is how the difference is presented.

- **It reads as a fork.** Setup today asks "Who pays for what this instance runs?" before anyone has run a job, and
  offers two kinds of business as the answers.
- **"Owner" is two things.** It is a mode, and a role on Team. A merchant instance has owners too.
- **Most of it is already a switch.** Settings has "Who pays", with You and Your customers, and choosing the
  second opens a sheet titled "Start selling?". The admin gains two or three pages and nothing moves.

So: an instance runs for its owner unless they say otherwise, and selling is turned on at setup or whenever they
are ready to charge.

### 12.2 What someone sees

1. **Setup asks one plain question, and Enter answers it:**

   ```
   You can change this later in the admin, under Settings. Say no if you bill people in your own product.
   Will you charge people through this instance? (y/N)
   ```

   - *No*, or Enter: selling is off, and sign-up is by invitation unless `--sign-up` says otherwise.
   - *Yes*: selling is on at the usual markup. Sign-up is still by invitation, so nobody can join and pay before
     the prices are set. The first-run list on Home gains two steps, "Set your prices" and "Let people join".
   - A script isn't asked. It passes `--mode`, or gets No.
   - Where the payment provider can't charge customers yet (12.4), it isn't asked either, and setup says why.
2. **With No, the admin is today's without the selling pages.** The first-run list on Home is unchanged: connect
   the engine, fund it, make a key, make a call.
3. **Settings ▸ Selling** has one line and one button:

   > **Selling is off.** You pay the network for everything that runs here, at its own price.
   > `Start selling`

4. **Start selling** is one sheet, with everything filled in so that it can be accepted as it stands:
   - *Your markup.* 1.3, with one real example beside it: "Text to video costs you $0.40. Customers pay $0.52."
   - *Who can join.* By invitation, or anyone. "Anyone" needs the app on, as now.
   - *The people already here.* See 12.3. Left out when there are none.
   - The button says **Start selling**.
5. **Afterwards** Pricing and plans and Billing are in the sidebar under Money, with Workspaces where the app
   is on, and Home and Costs show revenue and margin. Settings ▸ Selling reads "Selling is on", with
   **Stop selling** under it.

Nothing in the interface says "mode", "merchant" or "owner mode". An owner is only ever a person on Team.

### 12.3 The people already here

This is the part the Settings page does not handle today, and it matters more if turning selling on is
something people do later, with a team already using the instance.

With the app on, anyone without a role is a customer once the instance sells. A teammate who was invited to use
it would lose the admin pages they had, find their budget turned into credit, and be charged the markup. So the
sheet lists the people with no role and asks, once, with everyone kept on the team to begin with:

> **3 people use this instance without a role.** Keep them on your team, or make them customers.

Keeping them gives each the viewer role, which already exists and already leaves what they run out of revenue.
Giving it without an invitation is new (12.7).
One thing to weigh: a viewer sees everyone's jobs and costs, which these people could not before. If that is
too much, the alternative is a role that uses the instance and sees only its own, which is new work.

**Stopping** is the harder direction. Sign-up goes to invitation, as it does today, and nothing is deleted. But
today whoever was a customer would go on spending what they have left, now from the owner's money and at cost,
and could open their own pages in the admin. The sheet should say how many customers have credit left and how much, and pause
them unless the owner keeps them. Money already paid is not refunded by the switch.

### 12.4 When it can't be offered

The provider that works today, Clearinghouse Batteries, has no plans, credit packs or invoices
(`packages/api-client/src/provider/batteries.ts`), and who collects the money is open question Q2. On a live
instance, turning selling on would add a markup to prices and collect nothing. The button should
be there only where the provider can take payment, and otherwise the line says:

> **Selling isn't available yet.** It needs a payment provider that can charge customers.

An instance that already runs as `merchant` carries on as it is. One deployed as `merchant` can also turn selling
off and back on, whatever its provider can do. Where stopping can't be undone in Settings, the sheet says so first.

### 12.5 What stays the same

- `payments.mode` and its two values, in the config file, `get_instance` and the code. They are PymtHouse's
  words and a deployer may still set either.
- `--mode` at setup, for scripts and for someone who knows on the first day that they will sell.
- A config with no mode, and every instance running now. Nobody's instance changes by upgrading.
- The four use cases of section 1, the app as a separate place, and everything each case gets in section 5.

### 12.6 Decisions for the owner

| # | Question | Recommendation |
| --- | --- | --- |
| H29 | Is selling a switch, in place of a choice of mode? | Yes, as above. |
| H30 | What does a new instance with the app start as? | Not selling, with sign-up by invitation. Today the `full` preset is `merchant` with sign-up open. Someone launching a studio then has one more step, and nobody gives strangers an open door by accident. |
| H31 | Does setup still ask? | Yes, as a yes or no with No as the default (12.2). The first draft said not to ask. The owner pointed out on 16 December 2026 that someone who arrives meaning to sell should not have to find a switch in Settings. It asks what they intend, not which kind of business they are, and costs everyone else one key. `--mode` stays. |
| H32 | What happens to people with no role when selling is turned on? | Ask, with everyone kept on the team as viewers to begin with. |
| H33 | What happens to customers when it is turned off? | Say what is owed, and pause them unless the owner keeps them. |
| H34 | Is it offered where no provider can take payment? | No. Say why. |
| H35 | Which of the two is the product led with? | Those running it for themselves: it is closest to finished, and a merchant starts there too. The case against is that merchants could bring the network more usage. If some are already waiting, that should decide it. |

H35 is a judgement with no evidence behind it yet. Five conversations with likely users would test it: what they
would run, who would pay for it, whether they would charge on the first day, what they would do about billing
without this, and what would stop them.

### 12.7 Slices

1. **Words.** Settings ▸ Payments becomes Selling, with the line and the button. The CLI, `doctor` and README say whether
   selling is on. The local preview's cases become "Not selling" and "Selling", with the app on or off.
2. **Starting point.** Setup (H30, H31), with the docs that describe it.
3. **The sheet.** Markup with its example, who can join, and the people already here (H32). Who can join is
   saved with the settings, as now. The other two are new work: the default markup is set only in
   `instance.config.json` today, and Pricing and plans just shows it, and someone joins the team only by accepting
   an invitation, so there is no way yet to give a role to a person who already signs in.
4. **Stopping** (H33) and **not offered** (H34). The second needs the provider interface to say whether it can
   take payment, which `credit_packs` and `plans` say today only in part.

Slice 1 stands alone and is most of the gain. Slices 3 and 4 can wait for the payment provider, since until
then no live instance can sell.

### 12.8 What is built

Slices 1 and 2, on 16 December 2026, with four things worth knowing:

- **The `full` preset still says `merchant` and open.** An instance with no config file runs on it as it is, so
  changing it would change one that is running. Setup writes the new starting point instead.
- **`--mode merchant` starts by invitation too**, as Yes does. `--sign-up open` beside it opens the door. On its own
  it is refused, since nothing is sold by default and whoever joined would spend the owner's money.
- **The two extra steps on Home** are worked out, not remembered. "Set your prices" is done when a model has its own
  markup, or when anyone can join or already has. "Let people join" is done when sign-up is open or there is a
  customer, so an instance already selling isn't given chores. With the app off the second is "Add your first customer".
- **The row in Settings was reworked later that day** (decisions 252 and 253): one line, "Charge people
  for what they run", with a switch that opens the sheet.
- **Settings doesn't offer Start selling where the provider has neither plans nor credit packs** (H34, for the
  button only), so it agrees with setup. One that already sells can still stop.

- **Customers leaves the sidebar where nothing is sold** (decision 254, replacing that part of H11). There a customer
  is someone the owner's own product runs jobs for, so they are a line of what it costs: Costs has a Customer view
  once there is one, each opening the customer's page. `/admin/customers` goes there.
- **The switch is about who collects the money**, not who runs a business. An owner who bills people in their own
  product leaves it off, or those people would be charged twice. Its label and setup's question say "through this
  instance".
- **A customer's limit is "Spending limit" or "Balance"**, by whose money it is. It is one amount and never starts again
  each month, which an owner billing by subscription will want (Q50).

The sheet says what will happen to the people already here. It doesn't yet ask (H32), set the markup, or pause
customers on stopping (H33).

### 12.9 Tests

An instance with no mode reads as it did; a new `full` instance is not selling and not open; turning
selling on keeps a teammate a teammate; turning it off pauses a customer; and no page, message or CLI line says
"merchant" to a person, apart from the config file's own documentation.
