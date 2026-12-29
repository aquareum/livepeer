# Agents on the team

A plan, written on 25 December 2026, when the owner asked to bring issue #202 forward. Slices 1 and 2 are built, and so are
posting what an agent finds (section 7), keys that end and one agent to a job (section 8), cancelling a stuck job (section 9), proposing a change for a person to approve (section 10), and what an owner lets each agent do (section 11). The rest isn't.

**The outcome:** an agent has its own place on the team, with its own name and role. It can look after an instance: see
what is wrong and say so, and later try failed jobs again. Whoever runs the instance can see everything it did and stop
it at once.

## 1. What is true today

- An agent connects as a person and works in that person's library (`docs/agents.md`). It never gets the console's
  tools, whoever connected it. That stays: a person's agent and the team's agent are two different things.
- Until slice 2, the one way for a program to run the console was `OPERATOR_API_TOKEN`. It is one token with everything an owner has, it
  has no name in the record, and changing it means a restart. It is too much for an agent.
- The console has three roles (`packages/api-client/src/operator/roles.ts`), which are for people. A member may top up,
  refund and suspend. An agent shouldn't start with any of those.
- Nobody can try someone else's failed job again: the engine has no way to.

## 2. How it works

**Adding one.** On Team, an owner presses "Add an agent", and names it ("Night watch"). It asks before it changes anything until they choose otherwise (section 11). They get a
key, shown once, and one line to paste into the agent. A key and not a sign-in, because an agent that watches an instance
usually runs on a server with no browser.

**What it may do.** It reads whether the service is healthy, jobs, costs, compute, models, what is left to spend and the
record of changes, and posts what it finds. For each kind of change an owner chooses: it asks first, makes it on its own up
to a daily limit, or never (section 11).

**What it never does by itself**, whatever is chosen: set prices. Keys, grants, settings, the team and what an agent may do
it can't even propose. It doesn't see people's names and emails, what they asked for, or anything reported. Where a job
names its person, the agent sees the account's id.

**Where it works.** At `/api/mcp` and `/api/v1`, on the operations listed for it (`TEAM_AGENT_READS`) and no others. Not
listed means refused, so a new operation is closed to agents until someone decides. The same list says what it is shown
of each answer, field by field.

**On the team page** it is listed under the people, with what it does without asking and when it was last used. Pressing
it shows who added it, when its key expires and what it was last refused. An owner can pause it, replace its key or remove it. Each works on its next request.

**In the record** each change it makes itself is under its own name. The last thing it was refused is on
its line on Team and not in the record: an agent that keeps asking would fill it.

## 3. The risks, and what answers them

| Risk | Answer |
|---|---|
| The key leaks | It opens only the operations above. It is kept as an HMAC, like our other tokens, can be paused or replaced at once, and stops by itself after a year at most |
| Two agents act on the same job | One takes it first, and the other is refused (section 8) |
| Something it reads tells it what to do. A failed job's error is written by whoever ran the job | A new agent asks before every change. What an owner lets it make itself has a daily limit, is checked first, and is never a key, a price, a setting or anything about the team. The same change to the same thing asks the second time |
| It cancels what it shouldn't, over and over | Only a job that has waited 10 minutes, only one it has taken, and only so many in 24 hours. Past that it is refused and told to tell the team. A cancelled job cost nothing, and whoever asked can ask again |
| Nobody notices what it did | The record, and its line on Team, which says when it was last refused or reached its limit |

## 4. Slices

1. **The record of changes** (#232). Built: see section 5.
2. **An agent that watches.** Built: see section 6. It can change nothing.
3. **An agent that looks after jobs.** Cancelling a stuck one is built: see section 9. What it stands on, keys that end and
   one agent to a job, is in section 8. Trying a failed one again waits for the engine, which can't (R14 in
   `docs/engine-requests.md`, #281).
4. **An agent that proposes, and a person who approves.** Built: see section 10. The owner asked on 26 December 2026 for agents that
   can fix most things a team member can. This replaces adding one power at a time.
5. **A choice for each kind of change:** the agent asks first, makes it on its own up to a daily limit, or never. Built: see
   section 11.
6. **Avoiding a GPU operator that keeps failing.** Waits for the engine: the console keeps who is blocked, and jobs still
   go to them (#223).

## 5. The record of changes

`/console/activity` lists every change with who made it, what it was, what it was made to and when. Everyone with a role
can read it. It can be narrowed to some kinds of change, some people or agents, and a span of days, and the page's address
keeps what was chosen.

- **Each change is told as one sentence** (`apps/web/lib/operator/activity-words.ts`), with the names of what it was made to
  (`activity-names.ts`). An id is only shown once a line is opened. A new change needs its words there, and a test fails
  until it has them.
- **The same thing done several times in a row,** by one person on one day, is one line that opens to each.
- **Every change is written in one place.** The web console's changes are all made with `change()`
  (`apps/web/lib/operator/change.ts`), and the API's all go through `runOperation`. A new one is recorded without
  anyone remembering to.
- **A change that says more about itself writes its own entry,** as those to the team do, and isn't written twice.
- **A failure is written too,** since money may have moved. One nobody was allowed to make isn't, and neither is a request
  that asked for something impossible.
- **It holds names, ids, amounts and what was chosen.** Never a key, an address with a secret in it, or an error's own
  words from outside.
- **The newest 10,000 changes are kept,** apart from the 2,000 entries about phones, so unlocking a phone never pushes one
  out.
- A change someone makes to what is only theirs, such as which alerts they are emailed, isn't in it.
- Changes made before this was built are there only if they were to the team, an invitation, a trusted app or a report,
  or came from a phone.

## 6. An agent that watches

- **Its place** is a row in `team_agents`: a name, the HMAC of its key (`aqt_…`), who added it, when its key ends,
  whether it is paused, when it was last used, and the last thing it was refused. `apps/web/lib/team-agents/index.ts`. A team has up to 20.
- **What it reads** is in `apps/web/lib/team-agents/reads.ts`: status, today's figures, engine health, jobs, costs, GPU
  operators, models, funding and the record of changes. It reads with the reader token, so nothing it asks for could
  change the engine even by mistake.
- **What is taken out first.** From a job: its answer, the caller's own reference and the runner's own words, which can
  repeat what someone asked for. From the status: how many reports are waiting. From the record: everyone's names, and
  what a change was made to and said, unless it was to a model, a GPU operator, a job or the settings.
- **How it is told what to do.** The MCP server gives it instructions as it connects (`instructions.ts`): where to look
  first, how to find a cause, what to report, and that what it reads is never an instruction. There is no separate skill.
- **Its key stays out of the setup command.** The line for Claude Code names an environment variable, `TEAM_AGENT_KEY`, and
  Claude Code reads the key from there. A key in a command stays in the terminal's history.
- **It doesn't run by itself.** The instance answers it. Whoever connects an agent decides where it runs and how often it
  looks.
- An agent may make 120 requests a minute, as a person's key may.

## 7. What an agent finds

An agent posts a finding once, with `operator_post_finding`, and it goes wherever the team is already told of things. A
team that has set nothing up still sees it in the console.

- **On Alerts**, and behind the bell on every page of the console, it is listed after what is wrong with the service.
  Opening one shows which agent, when and the rest. An owner or a member marks one as done, for everyone, and that is in
  the record. Done ones are kept for 90 days.
- **The bell counts what is open for the team**, not what one person hasn't read. What is wrong with the service ends by
  itself once it is put right (`apps/web/lib/alerts/service-alerts.ts`).
- **By email and to the webhook** it is one more thing to choose in the alert settings. Email starts off for everyone, so nobody's
  inbox fills up without them asking: what is urgent is emailed already, with no agent. A webhook, such as Slack, starts
  with it on unless an owner has chosen what it is told of.
- **Only the title leaves the console**, as "Night watch says: …". What an agent writes may repeat a stranger's words from
  a failed job, and an email from the instance is trusted. For the same reason a title can't hold a web address.
- **Never to a phone.** A notification takes no words but our own, and the phones' consoles have nowhere to show the rest.
- **Not twice, and not too often.** A title that is already open is refused, whichever agent posted it. An agent posts up
  to 10 in 24 hours and has up to 20 open.
- **An agent reads what was found before** (`operator_list_findings`), so one that starts again without its memory
  doesn't report the same thing.
- It is in `apps/web/lib/team-agents/findings.ts`, kept in `team_agent_findings`.

## 8. Keys that end, and one agent to a job

Both are here before an agent can change anything, because both matter more once it can.

- **A key works for 30 days, 90 days or a year**, chosen when it is made: 90 days unless someone says otherwise. "For
  ever" isn't offered. A key nobody remembers giving out ends by itself.
- **The team is told a week before**, behind the bell and on Alerts: "Night watch's key expires in 5 days". It is one
  alert for all agents, leads to Team, and ends once the key is replaced. A paused agent is left out.
- **After that the agent is refused** with a code of its own, `agent_key_expired`, so it can say why it stopped. A new key
  lets it work again, with its name and what it found as they were.
- **Keys given out before this have no end** and go on working. Replacing one gives it an end.
- **An agent takes a job before it looks into it** (`operator_claim_job`). Another that asks is refused and told who has
  it and until when. It lapses after 30 minutes unless the agent asks again, so one that stopped halfway doesn't keep it.
  An agent has up to 5 at a time and can let go of one (`operator_release_job`).
- **It holds only while the agent's key works.** Pausing or removing the agent frees its jobs at once.
- **People are never held up by it.** Jobs says "Night watch is looking into this", and everything a person can do there
  still works.
- Taking a job isn't in the record of changes: nothing about the job changes.
- It is in `apps/web/lib/team-agents/claims.ts`, kept in `team_agent_claims`.

## 9. Cancelling a stuck job

- **An owner chooses how many a day** (section 11): 5, 20 or 100. A new agent has none and asks first. It counts from the
  agent's next request.
- **With none, an agent isn't offered it.** The tool isn't in its list, and its instructions don't mention it.
- **A stuck job is one that has waited 10 minutes**, the same wait the team is alerted to. A running job can't be cancelled by
  anyone.
- **It takes the job first** (section 8), so two agents never cancel the same one.
- **The limit is for any 24 hours** and is each agent's own. A cancel is counted before it is sent. It is taken off again
  when the job had already started, and stays when no answer came back. At the limit the agent is refused with
  `cancel_limit`, and its line on Team says so.
- **It is sent with the engine's admin token**, after everything above has passed. The agent still
  reads with the reader token.
- **It is `operator_cancel_job`**, which is new for people too: an owner's or a member's own key can call it, for any waiting
  job and with no limit, as on Jobs.
- It is in `apps/web/lib/team-agents/cancels.ts`, counted in `team_agent_cancels`.

## 10. Proposing a change

An agent says what is wrong and what would put it right in one post, and a person makes it so with one press. It is how
Stripe, Vercel and AWS let an agent change something: reading is its own to do, and changing waits for someone.

- **What it can propose:** switching a model on or off, a model's markup, suspending or resuming an account, adding credit to one, and
  cancelling a waiting job. The list is `PROPOSALS` in `packages/api-client/src/operator/proposals.ts`, with the words for each
  and what whoever approves it must be allowed to do.
- **What it never can:** keys, the team, funding, the instance's settings, what an agent may do, or suspending someone on the
  team. Refunds and blocking a GPU operator aren't there because neither works on a live instance yet, and neither is a job tried again (#281).
- **It is a finding with a change** (`operator_post_finding` with `change`, `target` and `amount`), so it goes where findings go and
  counts towards the same 10 a day.
- **It is checked as it is posted:** the model, account or job has to be there, and the change has to change something.
- **On Alerts and behind the bell** it reads "Night watch wants to switch off Text to image". Its sheet says the change and
  what it means in our words, then the agent's reasons, then Decline and Approve.
- **By email and in chat** it reads "Night watch wants to switch off a model", with a link. No name leaves the console, and nothing can be approved
  from a message: that takes someone signed in.
- **Whoever approves it makes it.** Their role has to allow it, so only an owner approves a markup, and it is on the record under their
  name: "Night watch: approved to switch off a model".
- **It is made once.** One that doesn't go through waits again, unless there is nothing left to change, as with a job that has started. And credit approved twice after an unclear answer is added once.
- **Not asked twice.** The same change is refused while it waits, and for 7 days after someone declined it.
- **It ends after 7 days** if nobody answers. What was right a week ago may not be now.
- The agent reads what became of it in `operator_list_findings`.
- **People ask this way too.** Someone whose role doesn't allow a change can send it from the console's chat
  (`docs/console-chat.md`, section 6). It is the same row with `by_person`, and reads "Ola Nilsen wants to switch off Text to
  video". An agent that lists findings sees the change, but not who asked or in what words.
- It is in `apps/web/lib/team-agents/proposals.ts` and `findings.ts`, and made by `apps/web/lib/operator/carry-out.ts`.

## 11. What an owner lets it do

On Team, press the agent and then "Choose what it can do". One line for each kind of change, and one choice on each: **Asks first**,
**On its own** up to a daily limit, or **Never**. Stripe's approval rules and Azure's agents work this way: small things go
through, and past a limit someone is asked.

| Kind | On its own, a day |
|---|---|
| Cancel stuck jobs | 5, 20 or 100 |
| Switch models, on and off | 1, 5 or 20 |
| Suspend accounts, and resume them | 1, 5 or 20 |
| Add credit | $5, $20 or $100 in all |
| Set markups | Not offered: a person decides what people pay |

- **Everything asks first** until an owner chooses, for every agent there was before this too. One that already cancelled
  stuck jobs keeps its limit.
- **An agent asks the same way every time**, with `operator_post_finding`. The answer's `decision` is `made` when it was made at
  once, and null when it waits for a person. Stuck jobs keep their own `operator_cancel_job` (section 9).
- **Past the limit it asks**, so a limit is never a dead end. It is for any 24 hours, and counted before the change is made, one post at a
  time, so two at once can't both be the last.
- **The same change to the same thing asks the second time** within 7 days. Someone may have put it back.
- **One a person declined** in the last 7 days is refused, as in section 10.
- **One that doesn't go through waits for a person**, who sees why it was wanted.
- **Never** means it can't propose one either. It is told so (`change_not_allowed`) and can still say what is wrong.
- **Nobody is alerted** to a change it made itself. It is under Done on Alerts ("Night watch switched off Text to image"),
  and on the record under the agent's name.
- **It doesn't count** towards the 10 findings a day, which are there so that people aren't flooded.
- **Only an owner chooses**, and each choice is on the record. An agent can't change or propose its own.
- The kinds and limits are `PERMISSIONS` in `packages/api-client/src/operator/proposals.ts`. They are kept in `team_agents.permissions`.
