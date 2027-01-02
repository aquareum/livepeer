# Threat model

What we protect, from whom, and the rules that follow. Read it before changing sign-in, sessions, keys, tokens, roles,
personal data, uploads or what an agent may do. These are the rules the code is held to: code that breaks one is a bug
to fix, and a change that means to alter one changes this page in the same pull request.

It exists so that decisions are neither careless nor over-cautious: a risk listed under "What we accept" needs no
extra defence.

## What is worth protecting

1. **Money.** Engine credentials and people's credits. A job costs real money the moment it runs.
2. **Control of an instance.** The console: prices, keys, settings, the team.
3. **What people make and say.** Prompts, conversations, uploads, results.
4. **Who people are.** Names, emails, and the link between a person and a job.

## Who is involved

| Party | Trusted with | Not trusted with |
|---|---|---|
| Whoever holds the host (its environment and database) | Everything on that instance | |
| Owner, member, viewer (console roles) | What `operatorCan` allows (`packages/api-client/src/operator/roles.ts`) | Anything above their role |
| A signed-in person | Their own work, and spending their own credits | Anyone else's, and the console |
| A connected agent or app, or an API key | The same as its person, through the API and MCP. An agent or a key with a spending limit, only what has a price first, up to that much a month, and a day if they set that too. A key also only until its end date, and only the models on its list, when it has them. A person's own key is also held to the owners' rules for everyone's keys, which its person can't loosen | The console, making keys, the account itself |
| A guest | Looking around, where the instance allows it | Running anything |
| A GPU operator | The content of the one job it runs | Who sent it, or anything else they did |
| The internet | Nothing | |

## Rules

**Credentials**

- The engine's admin, reader and builder keys stay on the server. None reaches a browser, a phone, an agent, a log or
  a commit.
- Use the least powerful token that works: a person's builder key for their work, the reader token for console reads,
  the admin token only for console changes and for setting up a new person's account. A viewer's client is built
  without the admin token.
- GitHub holds one key to the live instance, a Railway token for that one project environment, which can change and
  read everything in it, the wallet's keystore included. It is a secret of the GitHub environment `live`, never of the
  repository, so a job gets it only on `main` and only after a named person approves that job. The workflow checks that
  protection each time before it uses the key. Pull requests and forks can't reach it. No other workflow may name that
  environment, and a change to the workflow or its script waits for the project owner.
- Tokens we issue are stored as an HMAC keyed with `SESSION_SECRET`. What we must be able to read back (builder keys,
  names and emails, push tokens) is sealed with the same secret. A copied database without the secret signs nobody in
  and names nobody.
- The mail server in `SMTP_*` is given the addresses of the people alerts are emailed to, and what the alert says:
  a sentence with at most a count, the instance's name and a link, never an amount, an error or someone's name. The one
  exception is the title of what an agent on the team found, which is the agent's own words. Its
  password is sent only over an encrypted connection to a trusted certificate. A test goes only to the address of
  whoever asked for it, once a minute.
- The team's destinations are given the same sentence and link. An address is a credential, so only its host is shown and
  the record of changes names only the service. An owner adds up to ten in the console, where each is sealed with
  SESSION_SECRET. One more can be set where the instance runs as `ALERT_WEBHOOK_URL`, which can't be removed in the console.
  One typed into the console is held to what a shared key's address is, below, so an owner can't use it to reach
  what only the host can. Calls are signed, except to Slack, Discord and Teams, whose addresses are the secret. Redirects
  aren't followed, and nothing the receiver answers is kept or shown but its status. Discord is told to mention nobody.

- The wallet that pays for jobs never reaches the app, the console or a log. `./livepeer` makes it on the server, offline,
  shows its file and password once in the terminal and clears the screen. Two programs are given it, the signer and the one
  that sets its ETH aside (`wallet` in `deploy/compose.yaml`). Whoever gets into the server can take all of it, reserve
  included, which the terminal and the page both say. On Railway the wallet is in the variables of `paid`, and `wallet` reads
  them by reference when an instance turns it on (`docs/railway.md`, section 3). Whoever gets into the Railway project can take it.
- `./livepeer backup` and `./livepeer move` put the wallet and every secret of the instance in one file, locked with a password its
  owner chooses (`packages/cli/lib/locked-file.mjs`). The password is asked for in the terminal or read from stdin, never taken as an
  argument, and is kept nowhere. Whoever has the file can guess at it for as long as they like, so it has 12 characters at least.
  After a move the old copy refuses to start, since two would pay from one wallet.
- The one that sets ETH aside has no port, no other secret, no volume and no say over Docker, and listens on nothing.
  It asks the app for one of three words, at `/api/wallet`, and moves ETH only between the wallet and that wallet's own deposit
  and reserve. So whoever takes over the console or the app can stop this instance's jobs and have its ETH come back to its own
  wallet, but can't name an amount or an address, and can't move ETH out of the wallet. Asking takes the right to manage grants
  and a recent sign-in, and is in Activity. The route is open to anyone and says only whether jobs are stopped and how much of
  the ETH was the reserve, which Arbitrum One shows everyone. Someone else can call it in the program's place, so having been
  called decides only whether the button is offered: jobs are said to be stopped once Arbitrum One shows it. While the app can't be asked, nothing is done that would call off ETH on its way back. It stops when the
  file beside the wallet says so, which `./livepeer clearinghouse withdraw` writes, so ETH on its way back stays out. On
  Railway `SET_ASIDE` writes that file. It takes the contract's address from the RPC, so a dishonest RPC provider could name another.
- Card payments are taken by a service of their own beside the clearinghouse (`docs/card-payments.md`), so an instance never
  holds a Stripe key and never sees a card. That service holds a Stripe key and a clearinghouse admin key: whoever takes it over
  can add money to any tenant's funds without paying, and end any customer's credit. A refund or a dispute is acted on only after
  asking Stripe how much has gone back, so a forged or repeated message takes nothing. Its webhook's address carries a key made from the
  Stripe key by HMAC, in place of a signing secret that would have to be stored: a host's logs may hold it, and it lets
  someone make the service ask Stripe again, and nothing else. It has no way to spend or send any. An instance shows it the reader token,
  which says whose funds they are, and can't add to anyone else's. The amount and the tenant are read from Stripe, so
  neither the browser nor a forged message can change them. Only an operator who may manage grants, and signed in lately, can start one.
- Customers pay the same way, into the instance's own Stripe account. What a payment adds is less than was paid, by the markup, so
  the instance says how much and Stripe carries it, out of the payer's reach. Whoever says it gives the instance's funds
  away, so the service takes that only from the tenant's admin key, never the reader token, only with `CUSTOMERS_PAY=1`, and never
  for more than the funds have. The app opens a page for the signed-in person's own account and shows nobody another's
  purchase. A payer is only sent back to the instance's own address. The app passes Stripe's messages on unread, and the
  service checks Stripe's signature. The Stripe keys are in a file the app isn't given.
- Stripe's test payments are free, and what they add pays for real jobs. So the service won't start with a test key unless
  `TEST_PAYMENTS_ADD_FUNDS=1` says that is meant, nor with a live one without `TAKE_REAL_PAYMENTS=1`.
- An owner can buy ETH in the console on sample data only (`docs/buying-eth.md`). It is always for the instance's own wallet: the
  page names an amount and never an address. The buyer's email address and phone number go to the seller and are neither kept nor
  logged. That the ETH came is read from the wallet, and never taken from the seller.
- The images given the wallet are built only from `main`. The one that sets ETH aside is tagged by its program's own files, so
  the plan a person approves shows when that program changed. Someone who can write to the repository could still replace a tag.
- The address people send ETH to comes from `PAYER_ADDRESS` in `.env`, which only someone on the server can write, and no
  request can change it. It is never shown on sample data.
- When the ETH for a first amount is there, the app raises the grant to what an owner chose, whoever's visit finds it so. It
  is that amount and no other, once: the engine is given the same reference each time.

- A shared key's app can be told that a generation has ended, at an address an owner gives in the console. That owner may
  not hold the host, so the address must not reach what only the host can: `https` by name, every address the name has on
  the public internet and checked for each connection, no redirect followed, nothing read of the answer but its status.
  The address and its signing secret are sealed, and only the host is shown. A notice names the generation and how it
  ended, never the prompt or a link to the result. An address is never taken from an API request.

**Who may do what**

- A page is guarded in `proxy.ts` and again in its layout. Hiding a button is never the check.
- Every console action names what it needs with `requireOperator(action)`, and every operator operation declares
  `needs`. A test reads the source for ones that don't.
- A page someone may not see answers 404, as if it weren't there.
- REST and MCP requests reach an operation only through `runOperation` (`apps/web/lib/public-api/dispatch.ts`).
- What someone makes is private, and the console opens it only when it is reported: that one item, to a role that
  decides reports, until the report is decided. Whoever reports in Studio is told so first; an app that reports with an
  API key has to tell its own users. The web console never gets the library's own address and never names a person who
  reported. For an app it shows the key, whose it is, and the app's own id for its user. Every decision is in the audit
  log. A key or an agent reports only from its own account, and follows only its own reports.
- A reported reply is the one thing said in a chat that the console can read, with the message it answers. A chat may
  be kept on a device alone, so those words are copied into the report. They are erased when it is decided or when
  whoever sent it deletes their account. Where the instance no longer has the chat the words are the ones the device
  sends, so a report is what someone says they were told, not proof of it.
- One person can have 20 reports open at once. Whoever reports is never named, so the team couldn't stop someone who
  fills the queue. An API key isn't limited: the team sees whose it is and can revoke it.
- A phone is given a reported file's signed address, which works for a few minutes for anyone who has it.
  It asks for one only when someone taps to see it, and keeps no copy.
- Every change to the instance is in the audit log with who made it, whether it was made on the web, a phone or the API
  (`docs/team-agents.md`). Everyone with a role can read it. It never holds a key or a secret.
- An agent on the team has its own key, which opens only what `apps/web/lib/team-agents/reads.ts` lists: how the service
  is doing, and no person's name, email, words or report. It holds no role, and all it can write is what it found and which job it
  is looking into. Its key works for a year at most. An owner pauses it, gives it a new key or removes it, from its next
  request. What it reads can include text written by a stranger, such as a
  failed job's message, so an agent an owner left asking first can do no worse with bad advice than ask for a change
  nobody should approve.
- An owner can let an agent make a kind of change itself, up to a daily limit (`docs/team-agents.md`, section 11). At the most
  that is 100 stuck jobs cancelled, 20 models switched, 20 accounts suspended or resumed and $100 of credit in 24 hours, by
  an agent given all of it. The limits are counted in the database under a lock, before the change is made. The same change to
  the same thing asks the second time, so an agent can't undo what a person put back. It never sets a price. Each is on the record under the
  agent's name, and only an owner with a recent sign-in can loosen a choice.
- An agent can propose a change to a model, an account's status or credit, or a waiting job, and a person makes it. The
  change is said in our words with names we looked up, above the agent's own, so its reasons can't pass for what will
  happen. Whoever approves it needs the role to make it themselves and a sign-in as recent as making it themselves would. Approved, it is
  made once, with their client and never with the agent's key. Keys, the team, funding, settings and what an agent may do can't be proposed, and
  nor can suspending someone on the team. Credit is at most $1,000 at a time. One nobody answers ends after 7 days.
- What an agent posts may repeat that stranger's words. The console shows it as plain text under the agent's name, with
  no links. Only its title is emailed or sent to the webhook, always as the agent's own words, and one that holds a web address
  is refused. It never goes to a phone. An agent posts up to 10 in 24 hours.
- Someone removed from the team loses the console on their next request, not at their next sign-in. Their own API keys
  and the agents they connected stop then too: all of them where the team has no workspace, and those that spend from the
  company's workspaces where it has any. Shared keys they made keep working, since other systems depend on them, so replace
  one they may have copied. Changing their role to None takes only the console.
- Where there are workspaces, the one an agent spends from is chosen when it is connected and checked against the person's
  own. Once they leave it, the agent is refused. A member isn't told what a workspace has left, over the API either, and a
  key of the workspace's own can't share what its members made. A request from a page opened in another workspace is
  refused before anything is spent.

**How recent a sign-in must be**

- A web session ends after 30 days without use, and can be ended from the server at once.
- A console change needs a sign-in from the last 8 hours, except four everyday ones: switching a model on or off,
  cancelling a waiting job, dismissing a report and closing what an agent found (`needsRecentSignIn`). Someone at an
  unlocked browser could make those, and each is put right in the console or by asking again. Taking down a character
  or deleting a reported result can't be undone, so it asks. A change nobody has sorted asks. Joining the team, or adding a phone to the console, needs one
  from the last 5 minutes.
- An operator can confirm with a passkey of the console's own instead of at the sign-in page (`docs/confirm-in-place.md`). It
  works only inside a session that already stands and signs nobody in. Each answer counts once, for the change on
  screen, from a device that checked who held it. Setting one up needs the provider's sign-in from the last 5 minutes, so an
  unlocked browser can't be given a stranger's finger. Whoever can unlock a device a passkey is on, or the account it is
  shared through, can confirm there.
- How someone signs in is read from the identity provider with the `view-users` role the app already has, shown to that
  person and to owners, and kept nowhere. The app can't change it. Adding or removing a passkey and changing a password
  happen on the provider's own pages, which ask for a new sign-in first when the last isn't recent. If somebody else answers
  there, the browser's session stays as it was. The trip confirms no change waiting in the console.
- On a gateway the desktop app runs, whoever is at the app's window is its owner, with nothing to type. Only a request with the key that
  run of the app made can begin or finish a sign-in, so another program or a web page there can't (`testSignInRefused`, `docs/desktop.md`).
- Livepeer's own Studio can make and replace its person's API keys, and no other app, agent, phone or key can. It needs a sign-in or
  a confirmation from the last 15 minutes (`docs/api-keys.md`, section 17), so a stolen or unlocked Studio can't be turned into a key
  that outlives it. The confirmation is a new sign-in on the instance's own page. The code it gives opens nothing by itself and counts only for
  that person, in the Studio that asked. In the desktop app the page asks as well, since any program there could have opened it.
- A phone alone never administers an instance: each change there is signed in the phone's secure hardware after a face
  or fingerprint, for exactly that change.

**Money**

- Running anything needs a signed-in person, a key or an agent, and spends that person's allowance.
- OpenAI's format at `/api/v1/models`, `/images` and `/videos` takes an API key alone, never a browser's session, and goes
  through `runOperation`. The list of models is open, as `/api/v1/offerings` is. A request is read up to the size of the
  largest picture taken, only after its key is checked, and a picture in it is kept by the rules for uploads.
- `/api/fal` takes an API key alone, never a browser's session, and goes through `runOperation` like `/api/v1`. The address a
  fal library names in `x-fal-target-url` is read for its path and never called.
- A new agent starts with a monthly spending limit, which only its person can change or take away. They can add a daily one. So does a new key of a person's own. One made before 27 December 2026 has none until they set it, and a shared key has a budget instead.
- Mock-only mode never reaches the engine. Tests, CI and checks use it. A paid job on a live engine needs the owner's
  yes first.

**What comes from outside**

- An address someone else can write, such as where to go after sign-in, must never lead off this instance.
- Agents sign in with PKCE. The approval page can't be framed, asks every time, and says where the answer goes, because
  an agent's name is only what it calls itself.
- A token opens what its person approved, the MCP server or the API, and never the other.
- No app can sign people in but one an owner trusts, and Livepeer's own on a person's computer (below). Only an owner trusts one, by the exact address its people are sent back to. A trusted app has no
  spending limit and can do whatever its person could in their own browser, deleting their account included. Its people
  aren't asked first, so an owner should only list an app they run. It never does an operator's work. The app has to refuse an answer
  to a sign-in it didn't begin (`state`), since anyone can send a person to the approval address.
- Livepeer Studio on a person's own computer is taken by every instance that serves Studio, known by a return address on
  127.0.0.1 with `/studio/signed-in` (`docs/desktop.md`). Any program on that computer could use the address, so its person is asked every
  time, on the instance's page, which says to go on only if they just pressed sign in. One that fooled them would have what a trusted app has. It is a
  session of its own under Devices, named by the instance and not by the program, and can be signed out there.
- The instance's own Studio, run beside it, is the one app nobody has to list, known by the instance's own address with `/studio/callback`. It is an app like another:
  the instance strips its own cookies and any key from what it passes on, and Studio is given no credential. It believes the address it is told, so
  only the instance may be able to reach it: `start.mjs` binds it to 127.0.0.1. A Studio run elsewhere is told its addresses instead, and then ignores what a request says.
- A Studio that opens any gateway calls addresses strangers type. It calls public https addresses only, checked again on
  every connection, and follows no redirect. Each sign-in is sealed for one gateway and sent to no other (`docs/any-gateway.md`).
- `/connect/approve` can be opened signed out. It shows nothing then, and sends the person to sign in.
- The instance doesn't fetch an address a stranger gives it in order to register an agent.
- The test sign-in lets anyone in as the operator, so a production build offers it only to private addresses, and
  never on an instance that names a public domain, unless `ALLOW_TEST_SIGN_IN` says so.

**What people are told**

- The Privacy page says what each party sees. A change to what is kept, or sent to the network, changes that page in
  the same pull request (`packages/user-app/src/settings/privacy-tiers.ts`).

**The console's chat** (`docs/console-chat.md`)

- It changes nothing by itself. What it may read is a set list, and each read holds the reader token whatever the
  person's role. It has no tool for keys, the wallet or a command, and of the server it can read three logs (below).
- It can offer a change from the same list an agent may propose from, and a person makes it by pressing its button or
  typing yes. The change is said in our words with names we looked up. The browser sends which message, never the change, which is
  read from that person's own stored chat. Their role, and a recent sign-in where the change needs one, are checked as
  they press. It is made once, within a day, only while it is the newest thing said, and is on the record under their name.
- Someone whose role doesn't allow it can send it to the owners instead, 10 in 24 hours, which changes nothing until
  one approves it with their own role and sign-in. An agent on the team that lists findings
  sees the change and the id it is for, as with any proposal, but not who asked or in what words.
- Names and labels in what it reads can be anyone's words, so once a turn has read something it can't offer a
  change, a video or a picture. One is only ever made after a price is shown and the person says yes, from their own budget.
- The GPU operator that runs the language model sees the question, people's names, what they spent and why jobs failed.
  It is never sent an email address, a prompt, a result, a key, or a GPU operator's own error text.
- An Owner can ask what went wrong on the server (`docs/server-logs.md`). The console reads the end of its own log, the
  engine's and discovery's, never those of payments, the wallet, the database or sign-in. Keys, passwords, email addresses,
  prompts and the paths of addresses are taken out first, and the filter can miss one, so it is for Owners alone and
  no language model sees a line. The lines shown stay in that Owner's own chat, also after their role changes.
- The engine's and discovery's logs are read from a helper beside each, on the private network. It answers only a ticket the
  console signed for that program within 30 seconds, which it checks by asking the console. It has no key.
- An Owner with a recent sign-in can restart the engine or discovery from the chat. The ticket says it is for a restart, so one
  for reading can't be used for it. The helper stops and starts the one program it was started with, at most once in
  three minutes, and takes no command, argument or setting from the request. A restart ends videos being made, so the
  console refuses while there are any. Agents can't propose it, and payments and the wallet can't be restarted.
- On the Compose bundle an Owner with a recent sign-in can install an update (`docs/updates.md`, section 4). The app has no key to
  the host. A helper with Docker's socket, which listens on nothing, asks the app every five seconds what was pressed and
  takes only a version's number from it. It checks for itself that the number is a published release on `main` that follows what
  runs here, so whoever takes over the app can install a real release early and nothing of their own. Agents can't.
  On Railway the console leads to GitHub and starts nothing.
- The bundle asks GitHub for the newest release when System is opened or Chat is asked, and sends it the commit it runs.
- Answers are paid by an account of their own, given $5 out of Funding at a time and at most once a day.
  Every role may use it, viewers included, so this is the one thing a viewer can spend.

## What we accept

- **Whoever runs an instance can read what is on it.** Conversations and libraries are kept until the person deletes
  them, and are not hidden from the host. We say so; we don't pretend otherwise.
- **Whoever can act as an approver of `live` on GitHub can change the live instance.** That includes a computer where
  their GitHub account is signed in. Approving is a person's to do, never an agent's.
- **Whoever can publish a release of Livepeer can change every instance whose owner presses Update.** It is the same trust as
  running `git pull` there. Nothing installs by itself.
- **The helper that installs updates has the whole server.** It is on for new instances a person sets up, and
  `./livepeer updates off` takes it away.
- **A GPU operator sees the job it runs,** and isn't bound to forget it. Compute that can't see content is planned,
  not available.
- **Whoever gets into a server that runs its own clearinghouse can take its wallet's money,** what is set aside and the
  reserve included. Payments are signed with nobody there, so the key and its password are on it. We say so where ETH is
  sent, and advise a wallet used for nothing else.
- **Someone with both the database and `SESSION_SECRET` has everything.** We defend each on its own, not the pair.
- **A library file's address works for whoever has it,** for as long as the file exists. Its id is long, random and given
  only to the person whose library it is in, and each use is answered with a storage address that soon lapses. That is
  how pictures load on the web, in the apps and from an agent without a session.
- **A model's host reads the picture it is given.** Changing a picture, or starting a shot from one, hands whoever runs
  the model an address for that one file, which works for 16 minutes. The privacy page says so.

## When unsure

Refuse by default, say why in words the person can act on, and ask in the pull request. Don't add a prompt, a delay or
a limit for a risk that isn't here; add the risk here first.
