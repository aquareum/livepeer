# Workspaces: plan

Status: **approved by the project owner on 23 November 2026. The first build (section 8, slices 1 to 5) is
done on mocked data: the web user app and the web operator console.** Section 9 says what was built and where
it differs from the plan. Section 10, agreed on
25 December 2026 and not built, added instances that don't sell. **Section 11, agreed on 1 January 2027
and being built on sample data, is the plan from here: one kind of workspace for a company and its customers, side by
side on one instance. Where it differs from an earlier section, section 11 wins.**

A workspace is a shared account that several people belong to, each with a role, spending from one credit
balance. This plan settles what it is, then lists what gets built and in what order. It replaces the sketch in
`docs/architecture.md` ("Workspaces (planned, not built)"), which it mostly keeps.

PymtHouse will support shared accounts (John, 23 November 2026) but has not built them, so everything here
runs on mocked data behind the provider interface. The shapes are our best guess; each guess is marked
*assumption* and is a question for John in `docs/engine-requests.md` (Q18 to Q24).

## 1. What a workspace is

**A workspace is a billing account.** To the provider it is one account id that can be used anywhere a user
id is used today: it has an allocation (the credit balance), a plan, usage and API keys. To the engine it is
one actor. No money model changes and there is no second ledger; every existing provider function
(`getAllocation`, `getUserPlan`, `topUpAllocation`, `listUsage`) is called with the workspace's id instead of
the person's.

**A personal account stays what it is today, and is not a workspace.** Everyone keeps the account they got at
sign-up, shown as "Personal". It cannot have members. A workspace is a separate thing a person creates or is
invited to. Both are "accounts" in code (an id that owns a balance), so every screen works the same in either,
but nobody is asked to think of themselves as a workspace of one, and a personal account is never converted
into a shared one.

**A person can belong to several workspaces and switches between them.** The app acts in one account at a
time. The switcher sits at the top of the account menu: Personal, then each workspace with its balance, then
"Create workspace" and any invitations waiting.

Anyone signed in can create a workspace. A new one starts with no credit and no plan. The whole feature is
behind a provider feature flag (`features.workspaces`); with Batteries, which has no users, none of it shows.

## 2. What belongs to whom

| Thing | In a workspace it belongs to | Notes |
|-------|------------------------------|-------|
| Credit balance | Workspace | The workspace's allocation. Every member's work draws on it. |
| Plan | Workspace | One plan for the workspace. A member's personal plan is untouched and unused while they work here. |
| API keys | Workspace | A key spends the workspace's credit. It records who made it and outlives that person's membership. Changes in section 10.3. |
| Usage | Workspace | Each entry also records which member, or which API key, caused it. |
| Library | Workspace | Everything made here is shared with all members. Each item shows who made it. |
| Characters | Workspace | Private characters made here are the workspace's. Published characters stay public, as now. |
| Conversations | The member, inside the workspace | You see only your own chats. What a chat makes lands in the shared library. |
| Profile, sign-in, devices | The person | Unchanged. |
| Preferences (theme, enter sends, age confirmation, adult content, blocked characters) | The person | They follow the person into every account. |

When someone leaves or is removed, what they made stays in the workspace's library, their conversations there
are no longer reachable by anyone, and keys they made keep working until an admin revokes them.

## 3. Roles

Three roles, fixed. A workspace has exactly one owner. The instance roles (`user`, `operator`) are a
different thing and do not change.

| May… | Owner | Admin | Member |
|------|:-----:|:-----:|:------:|
| Make things and spend the workspace's credit | yes | yes | yes |
| See the balance, the plan and the member list | yes | yes | yes |
| See their own usage | yes | yes | yes |
| See everyone's usage | yes | yes | no |
| Invite people, cancel invitations | yes | yes | no |
| Remove a member, change a role between admin and member | yes | yes (not the owner) | no |
| Make and revoke API keys | yes | yes | no |
| Rename the workspace | yes | yes | no |
| Change the plan, buy credit | yes | no | no |
| Transfer ownership | yes | no | no |
| Leave | after transferring | yes | yes |

The line is simple to say: **the owner handles money, admins handle people and keys, members make things.**
Members cannot make API keys because a key spends shared credit with no person behind it. (Section 10.3 gives a
key a person, so members can.)

The rules live in one pure function in the API client (`can(role, action)`). The API client refuses with it,
the screens hide with it, and it has its own tests. The role is read from the provider on every action, never
trusted from the session cookie.

## 4. Usage and limits

- In a workspace, **Settings → Usage** shows the workspace's total as today. Owners and admins also get a
  "By member" table: person, role, credits used this period, jobs, last active, with one row per API key
  ("Render agent, API key"). Members see only their own figures and entries.
- The same per-member figures appear beside each person on the members list.
- **Member limits: not in the first build, and planned in section 10.2.** A limit only works if whoever debits
  the balance enforces it, and that is the provider. An app-side check would be a ledger by another name and would not cover API keys.
  A nullable `monthly_credit_limit` on a member is added only once John confirms PymtHouse can enforce it
  (Q22). Until then an admin's tools are the usage table and removing someone.

## 5. Inviting, joining, leaving

- **Invite by email, with a role** (admin or member). The provider holds the pending invitation and sends
  the email (*assumption*, Q20), so the app keeps no email addresses of its own, in line with the decision
  that PymtHouse holds user records. An invitation lasts 7 days and can be resent or cancelled.
- Pending invitations are listed under the members, with "Copy link" beside each. In mock mode no email is
  sent, so the link is how joining is tested.
- **Joining:** the link opens `/join/<token>`: sign in if needed, see the workspace's name and who invited
  you, accept or decline. A signed-in person whose email has an invitation waiting also sees it in the
  account switcher. Accepting switches them into the workspace.
- **Leaving:** any admin or member can leave from the workspace settings. They land back in Personal.
- **Removing:** owner or admin, with a confirmation that says what stays behind (section 2).
- **Transferring ownership:** the owner picks an existing member, confirms by typing the workspace's name,
  and becomes an admin.
- **Deleting a workspace: not in the first build.** What happens to unspent credit is a provider policy we
  don't know yet (Q23). An operator can suspend one meanwhile.

## 6. The operator console

- A new **Workspaces** page beside Users: name, owner, members, plan, budget, spent, remaining, status.
- **Workspace detail:** members with role and usage, pending invitations, plan (assign), budget (top up), API
  keys, recent usage, and Suspend / Resume. The plan, top-up and usage parts are the existing user-detail
  parts given a workspace's id.
- **Suspending a workspace** pauses its allocation: nobody can spend from it and its keys stop working.
  Members can still sign in and use their personal accounts. Suspending a *person* (as today) stops them
  everywhere.
- **User detail** gains a short "Workspaces" list: which ones the person belongs to, and their role in each.
- Reads use the reader token; suspend, assign plan and top up use the admin token, as for users.
- The console on phones gets none of this in the first build.

## 7. Provider interface additions

All mocked, in the shape we expect PymtHouse to expose. Batteries reports `features.workspaces: false` and
throws `UnsupportedByProvider`.

```
features.workspaces: boolean

Workspace           { id, name, status: active | paused, owner_id, member_count, created_at }
WorkspaceMember     { workspace_id, user_id, name, email, role: owner | admin | member, joined_at }
WorkspaceInvitation { id, workspace_id, workspace_name, email, role, invited_by, token, expires_at,
                      status: pending | accepted | declined | revoked | expired }

workspaces:
  list()                               every workspace (operator)
  listForUser(userId)                  the person's memberships: workspace and role
  get(id)
  create({ name, ownerId })
  rename(id, name)
  setStatus(id, status)                also pauses or resumes the allocation
  listMembers(id)
  setMemberRole(id, userId, role)
  removeMember(id, userId)             also how a member leaves
  transferOwnership(id, toUserId)
  listInvitations(id)
  listInvitationsForUser(userId)
  getInvitation(token)
  invite(id, { email, role, invitedBy })
  revokeInvitation(invitationId)
  acceptInvitation(token, userId)
  declineInvitation(token, userId)

usage:
  UsageEntry gains  member_id (the person; null for an API key) and key_id (null for a person)
  listUsage / getUsageSummary filters gain  memberId
  getUsageByMember(accountId)          one row per member and per key: credits, jobs, last_used_at
```

`budgets` and `plans` do not change: their `userId` argument is read as "account id" and is renamed so in the
types.

**Assumptions to confirm with John** (Q18 to Q24 in `docs/engine-requests.md`): a workspace id works wherever
an `externalUserId` does; three fixed roles and several workspaces per person; PymtHouse holds and emails
invitations; usage records name the member or key; whether a per-member limit can be enforced; whether plans
are per seat and what happens to credit when a workspace closes; and that pausing a workspace is separate
from pausing a person. One question for Mike (R10): a job run by a workspace's actor needs to carry which
member ran it.

**In the app:**

- The session cookie gains the current account id. Switching is a server action that checks membership with
  the provider and reseals the cookie. When workspaces go live, switching also swaps the builder key for the
  workspace actor's; mocked until then.
- API client, user side: `listAccounts`, `createWorkspace`, `getWorkspace` (members, invitations, my role),
  `renameWorkspace`, `inviteMember`, `revokeInvitation`, `getInvitation`, `acceptInvitation`,
  `declineInvitation`, `setMemberRole`, `removeMember`, `leaveWorkspace`, `transferOwnership`,
  `getMemberUsage`. Existing account functions (`getAccount`, `getUsage`, `buyCredits`, `changePlan`, keys)
  act on the current account and check the role.
- API client, operator side: `listWorkspaces`, `getWorkspace`, `setWorkspaceStatus`; the existing plan and
  top-up functions take a workspace id.
- All new entries go in the data-source map as `mock`, and in `docs/data-sources.md` and `docs/ui-actions.md`.

## 8. Which clients, and in what order

**First build: the web user app and the web operator console.** One pull request, a commit per slice:

1. Types, the `workspaces` area of the provider interface, the mock with one seeded workspace, the role
   rules, and tests for all three.
2. API client functions, the data-source map, the current account in the session, switching.
3. Web user app: the account switcher, create workspace, **Settings → Workspace** (name, members, roles,
   invitations, leave, transfer), the `/join/<token>` page, usage by member, and plan, credit and key screens
   that respect the role (a member sees "Ask Inés, the owner" instead of a button).
4. The mock library, characters, conversations and keys kept per account, so switching shows that account's
   things. Today those mock stores are shared by everyone.
5. Operator console: Workspaces list and detail, suspend, and workspaces on the user detail.

Screenshots (dark, light, mobile width), design decisions logged and docs kept current after each, as
`CLAUDE.md` asks.

**Not in the first build:** member limits, deleting a workspace, per-seat pricing, a workspace avatar, public
`/api/v1` operations for managing a workspace, and the console on phones.

**Native apps (built 23 November 2026, `docs/mobile/plan.md` §19).** A phone switches between the person's
own account and the workspaces they belong to, from the top of the account tray, and everything it then shows
and makes is that account's. Three operations carry it: `list_accounts`, `switch_account` (the device session
record holds the current workspace's id and nothing else) and the current account in `get_me`. An invitation
is answered from the same tray (`accept_invitation`, `decline_invitation`). Managing a workspace (creating
one, inviting, roles, transfer, leaving) stays on the web, as buying credit does.

## 9. What was built (23 November 2026)

All five slices, as planned, on mocked data behind the provider interface. Where to look:

- Provider interface and mock: `packages/api-client/src/provider/types.ts` (`workspaces`, `usage.getUsageByMember`,
  `features.workspaces`) and `provider/mock.ts`. Two seeded workspaces: Northlight Studio (owner Inés, with
  the demo user Adam as an admin) and Harbour Films (which has an invitation waiting for Adam).
- Role rules: `packages/api-client/src/workspaces.ts`.
- API client: the functions in section 7, in `packages/api-client/src/index.ts`, all `mock` in the
  data-source map.
- Web: the switcher in the account menu, `/studio/settings/workspace`, `/join/<token>`, and role-aware Plan, Usage
  and API keys. Console: `/operator/workspaces` and `/operator/workspaces/<id>`.
- Screenshots: `docs/screenshots/` (`account-switcher-*`, `settings-workspace-*`, `settings-usage-workspace-*`,
  `settings-plan-workspace-*`, `join-workspace-*`, `operator-workspace*`). Design decisions 107 to 113.

Differences from the plan, and things worth knowing:

- **Resend is not its own provider call.** Inviting an address that already has an invitation waiting renews
  it (same link, new 7 days), so "Resend" is `invite` again.
- **An invitation link works for whoever holds it,** as long as they are signed in; it is not tied to the
  invited address in the mock. Whether PymtHouse ties it is part of Q20.
- **A workspace's API key works in that workspace** when it calls the instance API, with no person behind it,
  and may only make things. The mock does not yet record usage against keys it issues; the seeded figures
  show what that will look like.
- **The mock does not debit a balance when something is made** (it did not before either), so usage and
  balances are seeded figures and do not move as members work. Top-ups and plan changes do apply.
- **Personal accounts still share one mock library, cast and key list,** as before this work. Only workspaces
  were given their own, since that is what switching needed.
- **Trying it as a second person:** development sign-in offers two people, Adam (user) and Sam (operator).
  Invite `sam@example.test` from a workspace, sign in as the operator, and the invitation is in Sam's account
  menu.
- **Added to shared types, so the generated mobile models changed** (regenerated, never edited by hand):
  `UsageEntry.member_id` and `key_id`, `MediaItem.made_by`, `ApiKey.created_by`, and
  `ProviderFeatures.workspaces`. The apps read none of them yet.

## 10. Both kinds of instance (agreed 25 December 2026, not built)

Sections 1 to 9 describe workspaces on an instance that sells, where each one is a customer's team. People also run
an instance only for their own company. They need the same thing for a different reason, so the one feature covers
both, and whether the instance sells (`payments.mode`) decides how it behaves. Nobody is asked to choose a kind of
workspace.

### 10.1 What differs

| | Selling off: a company's own instance | Selling on: a business with customers |
|---|---|---|
| A workspace is | The company, and later a team in it | A customer's team |
| Who creates one | Whoever runs the instance | Any signed-in customer |
| What a new person starts in | The company's one shared workspace | Their own personal account |
| Personal account | None: there is no personal money to spend | Yes, beside any workspaces |
| Where the money comes from | The company's funds | The customer |
| Who sees spending | Whoever runs the instance, for every workspace. A member, their own | A workspace's owner and admins, for theirs. Whoever runs the instance, for all |

**A company starts with one workspace, and everyone invited joins it.** With only one there is no switcher, and
nothing in the interface needs to say "workspace". Whoever runs the instance can add more when teams need separate
money.

This settles how a team shares an instance with selling off: they share one workspace. It replaces the part of H5 in
`docs/owner-and-merchant.md` that kept Workspaces off those instances.

### 10.2 One balance, with limits inside it

- A workspace has one balance, and everyone in it spends from that.
- A person can have a limit inside it, by day, week or month. It counts everything they run, in the interface or with
  any key of theirs, revoked ones included. A new key is not a new limit.
- A shared key can have a limit of the same kind, so a script that goes wrong can't empty the balance.
- No limit is set unless someone sets one. Owners and admins set them.
- A job past a limit is refused before it is paid for. The message says which limit was reached and when it starts
  again, and the API gives both as fields.

**The clearinghouse enforces limits, not the app.** The app keeping count would be a second ledger, and would miss
whatever doesn't come through it. It needs three things, which build on each other (Q52 in
`docs/engine-requests.md`):

1. Each job on a shared balance is recorded against the person or key that ran it.
2. A limit for a person or a key inside a shared balance, checked before a job is paid for.
3. Limits that start again on a schedule.

### 10.3 Keys

| | Personal key | Shared key |
|---|---|---|
| For | Someone's own tools and agents | An app or a backend |
| Who makes one | Any member | Owners and admins |
| Counts toward | That person's limit | Its own limit |
| When its maker leaves | It stops | It keeps working |

The API page already separates the two. Today a key keeps working after its maker leaves until an admin revokes it.
That is right for a backend and wrong for a person, who could go on spending. Removing someone says which of their
keys will stop, and which shared keys they made will carry on.

### 10.4 Invitations

- Whoever invites gets a link to send however they like. An email address is optional, so joining doesn't wait on a
  provider that sends email.
- A link works once and lasts 7 days. It is shown when it is made, and can be withdrawn while it is waiting.
- An invitation says which workspace it is for and the role. When a company has several workspaces, one invitation can
  cover more than one.

This changes section 5, where the provider sends the email and "Copy link" is beside it.

### 10.5 Who sees what

- **In a company's workspace, what someone makes is private to them until they share it with the workspace.** With one
  workspace for everyone, sharing by default would show each person's tries to the whole company. The library says
  which things are shared, and sharing can be undone. A customer's workspace keeps to section 2, where the team shares
  one library.
- When someone leaves, what they shared stays. What they never shared is not shown to anyone else. Whether it is
  deleted then or after a while is still to settle.
- **Whoever runs the instance sees a workspace's members and spending, and not its library or conversations,** unless
  they are a member of it. This is what the interface and the API show. It is no promise about someone with access to
  the instance's database or storage, and the interface shouldn't make one.

### 10.6 Order

1. Selling off: one shared workspace, invitations by link, and the two kinds of key.
2. Limits for a person and a shared key, as the clearinghouse can enforce them.
3. Selling off: more than one workspace.
4. Selling on: a customer's workspace, which also needs customers to be able to pay.

### 10.7 Still to settle

- **An instance already running with selling off.** Each person there has a budget and things of their own. What moves
  into the shared workspace, and what happens to an unspent budget, needs a plan.
- **Whether this can change without restarting the engine.**
- **What happens to things a person never shared, after they leave** (10.5).

## 11. One kind of workspace, for a company and its customers (agreed 1 January 2027)

Section 10 made a workspace either a company's own or a customer's, by whether the instance sells. An instance that
sells needs both at once: the company's own people make things too, and a customer may also work for the company. So
there is one kind of workspace, and everyone who signs in belongs to at least one.

The examples below are an instance run by Adam. Sam is a coworker. Dana works at Acme, a customer, and is later
invited to do some work for Adam's company.

### 11.1 The rules

1. **Everyone works in a workspace, and it pays.** There is no separate personal account. Someone who signs up gets a
   workspace of their own with one person in it. Inviting a second person is all it takes to make it a team's.
2. **One workspace is the company's.** Every instance has exactly one, made at setup. The instance's own funds pay for
   it. Customers pay for all the others. That is the only difference between them, and it is a field on the workspace
   (`paid_by: instance | customer`), not a second kind.
3. **A person can be in several, with a role in each.** Being in the company's workspace doesn't open the console.
4. **The Team is the people in the company's workspace.** It is one list, in the console. Each person has a console role
   (owner, admin or the others there are now) or none. Removing someone once closes the console to them, takes them out
   of the workspace and stops their own keys. Agents on the Team stay listed there and aren't members of a workspace.
5. **Nobody learns of a workspace they aren't in.** The interface, the API and MCP answer for it as they do for one that
   doesn't exist.

With one workspace there is no switcher. The menu under the person's name shows which it is. With two or more, that
menu lists them.

| | Adam | Sam | Dana, at first | Dana, once invited |
|---|---|---|---|---|
| Workspaces | My team | My team | Acme | Acme and My team |
| Who pays | The instance | The instance | Acme | Whichever she is working in |
| Console | Yes, as owner | No | No | No |

### 11.2 What changes from sections 1 to 10

| Before | Now | Why |
|---|---|---|
| A personal account sits beside workspaces (1) | It is a workspace with one person in it | One idea to learn. Nobody has to choose between personal and team, or move things when a team starts |
| `payments.mode` decides what every workspace is (10.1) | `paid_by` on each workspace | A company and its customers share an instance |
| Customers' libraries are shared, a company's is private (2, 10.5) | In every workspace, what someone makes is theirs until they share it | Dana is in one of each. A rule that changes as she switches is how something gets seen by mistake |
| Members see the balance (3) | Owners and admins see it. A member sees what they have spent, and what is left of their own limit if they have one | A customer invited to help shouldn't read the company's funds |
| Money is shown one way across an instance | In dollars at the network's price where the instance pays, and in credits where a customer does | The company doesn't buy its own credits or pay its own markup |
| A company's people are listed twice, on Team and as members (6, 10) | Team is that list, and each person's console role is on it, or none | One place to add or remove someone. An instance that doesn't sell works this way already |
| Members has a row in the menu under a person's name | It is the People tab in Settings, for a customer's workspace. The company's people are managed on Team | Inviting is rare, and a member has nothing to do there |
| Customers and Workspaces are two console pages (6) | One page, Workspaces: the company's first, then customers' | A customer is a workspace. People are listed inside it |

Roles (3), keys (10.3), limits (10.2) and links (10.4) stay as planned for a customer's workspace. In the company's, the
console role decides: owners on the Team have the owner's part, since they add money in Funding; anyone who may invite
people to the instance has the admin's; everyone else is a member.

Comparable products: Runway keeps what someone makes in their own space until it is moved to the workspace's, and its
members share one pool of credits. OpenRouter puts everyone in an organisation into a default workspace, lets someone be
in several, and has keys that belong to a workspace and not a person.

### 11.3 Inviting and removing

- An owner or admin makes a link (10.4). The sheet says whose money the person will spend and, to an admin or owner, how
  much is left.
- With an email address given, only an account with that address, confirmed, can use the link. Without one, whoever
  holds the link can, so the members list shows each new person and who invited them.
- Someone new to the instance can join by this link where sign-up is open or by invitation. **They get a workspace of
  their own too**, as everyone does, so what they make with their own money has a place the company can't see. An
  instance that only serves its own company has no such place, since nobody there pays for themselves. Where sign-up is
  closed, only the Team can let new people in.
- The page a link opens says who pays, that what they make is theirs until they share it, and that their other
  workspaces stay as they are.
- Removing someone lists their keys: their own stop, and shared keys they made carry on. Agents and apps they connected
  to this workspace stop too. Their other workspaces aren't touched.
- **In the company's workspace this is done on Team, once.** Today, taking someone off the Team leaves their personal keys
  working. With one list, removing them stops those too. Taking away only the console is changing their role to none.
- Whoever has no workspace left sees a page that says so, with a way to make one where sign-up is open.

### 11.4 Keeping workspaces apart

These are requirements, each with a test:

- **A request says which workspace it is for.** The session remembers one, so two tabs can disagree: a tab still showing
  Acme could spend the company's money after a switch in another. Each page sends the workspace it was drawn for, and a
  request that spends is refused when that isn't the session's. The page then offers to reload.
- **A job belongs to the workspace it was started in.** Switching doesn't stop it, move it or change who pays.
- **Membership is read on every request.** A removed member's next request is refused, in the interface, the API, MCP and
  the phone apps.
- **A key, an agent's connection and a connected app each belong to one workspace,** chosen when they are made. An agent
  never follows its owner from one to another. Where someone has more than one, connecting an agent asks which.
- **Chats, memories and uploads stay where they were made,** including those kept in the browser. What Studio remembers
  from Acme is never used in the company's workspace.
- **Characters are private until shared,** as everything else someone makes is.
- **A member is never told the balance,** by a page or by the API. Out of credit, they are told who can add more, and the
  owner and admins are warned before it runs out.
- **An admin can't see what someone hasn't shared.** They see that a job ran, which model and what it cost, and not the
  prompt or the result. Whoever runs the instance sees the same for every workspace. The exception is a report, which
  shows the Team the thing reported, as now. None of this is a promise about someone with the instance's database.

### 11.5 Moving what exists

- **A customer's account becomes a workspace with the same id,** so its balance, plan, keys, library and chats stay where
  they are and nothing is copied. It takes the person's name until they change it.
- **Nobody else's things move either, where the instance sells** (settled 2 January 2027). Whoever runs it has a workspace
  of their own like everyone, with what they had before and their balance in it, and starts there. The team's first
  workspace opens empty beside it, with nothing in its balance until an owner adds some. This replaces a move of the
  owner's things and money into the team's, which couldn't have been undone simply. Turning workspaces off again leaves
  what was in people's own where it was. A test in `workspace-store/live.test.ts` holds all of this.
- **For an instance that doesn't sell, not built:** people move into the team's one workspace. Their things come with them, unshared. Their keys
  keep working and now spend from the company's balance. What was left of each person's own budget goes back to the
  company's, and that amount is offered as their limit.
- That move is shown to whoever runs the instance before it happens: who moves, and how much money goes back. It needs
  their yes, and it can be run again safely if it stops partway. Money goes back last, once everything else has moved.

### 11.6 Connecting it to the real engine and clearinghouse, and the order

This doesn't wait on the clearinghouse, as this section first said. Read from the engine's and our code on 1 January
2027, and not yet run against a live engine:

- **A balance for each workspace.** The engine's account id (`actor_id`) can be any string, so a workspace gets an
  allocation and a builder key of its own, as each shared API key has (Q48, `docs/api-keys.md` section 12).
- **Who spent what.** The engine records a job against the workspace. Our server starts every job, so it notes the person
  or key beside the job's id, as `customer_jobs` does for an app's customers. The cost is still read from the engine.
- **Limits for a person.** Held by our server before a job starts, as spending limits on keys are
  (`apps/web/lib/api-keys/spending.ts`). A model priced by the second can pass a limit by part of one job. Q52 asks the
  clearinghouse to hold them itself, which would be exact, and can come later.

Before real workspaces are turned on: limits for each person, since one person or one script could otherwise spend it
all; the separation in 11.4; and the phone apps' update, so none of them shows a library by the old rule. One small paid
test, which needs the owner's yes, shows that a workspace's own account works end to end.

1. On sample data: workspaces for everyone, the menu, the library's Private and Shared, and invitations by link. **Built
   (2 January 2027), section 11.8.**
2. On sample data: Team as the company's one list, removing people and their keys, several workspaces for the company,
   and the console's Workspaces and Customers.
   **Built (2 January 2027), section 11.9.** That removing someone stops their keys is live everywhere.
3. The separation in 11.4. **Built on sample data (2 January 2027), section 11.10.**
4. The connection above, with limits for each person, and the paid test.
5. The phone apps, which have the switcher already and need the library's two parts. **Built (2 January 2027),
   `docs/mobile/plan.md` section 24.**
6. What exists, which needs no moving where the instance sells (11.5). **Built (2 January 2027).** Then turning it on.

### 11.7 Still to settle

- **What happens to things someone never shared, after they leave.** Proposed: nobody can open them, and they are
  deleted after 30 days. If the person is invited back within that time, they have them again.
- **A customer closing their workspace with credit left** (Q23).
- **Moving something from one workspace to another.** Not at first. Downloading and uploading does it.

### 11.8 The first step, as built (2 January 2027)

On sample data, on an instance that sells (`hasWorkspaces` in `apps/web/lib/api.ts`). Everywhere else each person keeps
the one account they have. Before this, a real instance that sells offered "Create workspace" on sample data; it no
longer does.

- **Each person's own workspace has the person's id,** so 11.5 needs no copying. `openFor` in the provider interface makes
  it the first time they are seen. Files and chats kept before there were workspaces name none, and are read as being in it
  (`libraryOf` in `media.ts`), so they stay in view and go when the account does. The sample person who runs the instance starts in the team's (`wsp_company`), with their own beside it.
- **The menu** lists a person's workspaces under their name, each with how many people are in it. The one
  they are in also says what is left, where they are shown it. The others don't: that is the money about to be spent,
  and nobody picks a workspace by what is in it. With one workspace there is nothing to switch. Members and Create workspace are gone from it: both are on
  the People tab in Settings.
- **The library** is of one workspace at a time. With two or more people in it, it has Private and Shared, and a thing is
  in one of them: pressing Share moves it. Only who made something can share it, take it back or
  delete it (`shareMedia`, `share_media`). An API key of the workspace's own has no person behind it, and sees all of it.
- **The company's workspace** shows dollars at the network's price, and refuses anything bought in it.
- **The phone apps** go on calling the workspace with a person's own id their personal account (`seenBy`, `seen(by:)`), so the
  chats a phone keeps are still found. An app from before this shows it as a workspace, and its kept chats apart from it.
- **An invitation** is a link. With an address, only that account can use it. No email is sent.

Left for the steps above: what is shared is kept in memory with the rest of the sample library, and needs a column beside
`media_files`; a member's pages don't show the balance but the API still answers with it, since withholding it changes
what the phone apps read; characters in a workspace are still everyone's there; agents are connected to the workspace
someone is in, without asking; and an instance that doesn't sell still has the accounts it had.

### 11.9 The second step, as built (2 January 2027)

- **Team is the company's one list.** It has everyone in the company's workspace, each with a console role or None, and
  everyone it adds, removes or gives a role is put in the workspace to match (`seatTeam` in `apps/web/lib/workspaces.ts`):
  an owner is an owner there, a member is an admin, since they may invite people, and a viewer or someone with no role is
  a member. The workspace may have several owners and keeps at least one. Studio and the API refuse to invite, remove or
  change the company's people and say where it is done. Leaving that workspace is leaving the team.
- **Removing someone** shows their keys first, each with Stops working or Keeps working. Their own keys and connected
  agents that spend from the company's workspace stop, they leave the workspace, and the console is closed to them. Their
  account, other workspaces and shared keys stay.
- **On an instance with no workspaces, live ones included,** there is nowhere else for a teammate's keys to spend from, so
  all of their own keys and connected agents stop. Their account stays, and an owner can suspend it.
- **None, as a role,** takes only the console away. Keys and the workspace stay.
- **A company may have several workspaces** (the owner, 1 January 2027), such as Marketing and Product, each with its own
  budget, library and people. The first is the Team itself. Another is made on Workspaces with a name and a budget, and
  takes people from the Team. Owners are in all of them, and someone's part in one still goes with their console role
  (`companyWorkspaces` and `seatTeam` in `apps/web/lib/workspaces.ts`). Leaving one of these leaves only it. Leaving the
  team leaves them all, and someone's own keys and agents in each stop.
- **Workspaces leaves out the one each person is given, until they share it** (the owner, 1 January 2027). Otherwise it
  would repeat Customers. It is told by its id, which is the person's, so renaming it changes nothing. One that someone made
  is always listed. Nothing is labelled personal: the menu says Just you, or how many people.
- **Words people read say team, and never company** (the owner, 1 January 2027). Whoever runs an instance may not be a company.
  The filter is Your team, the badge Team, and the first workspace starts as My team. This document and the code still say
  company for the workspaces the instance pays for.
- **Workspaces lists them all, and Customers lists people** (the owner, 1 January 2027). Workspaces has All, Your team and
  Everyone else's, which may be a customer's or a teammate's, since a teammate can
  be both. In All, the company's come first and are marked. Search finds a workspace by its people. Customers has each person with
  the workspaces they share and what they spent in all of them, but not what is left, which the workspaces hold, then the customers an owner's own backend made, who
  work in none. Someone on the Team is there only when they are in a workspace the company doesn't pay for, marked On your
  team (`workspacesOfEach`). A live instance that sells has Customers as before, and no Workspaces page.

Still on sample data only: everything about the workspace itself. What changed on live instances is the keys.

### 11.10 The third step, as built (2 January 2027)

- **Characters are private until shared,** as everything else is. Someone making or editing one in a workspace of two or
  more chooses who can use it: only them, the workspace, or the whole instance where that is on.
- **Only owners and admins see what is left.** The API tells a member the balance is withheld and not how much it is
  (`withheld` in `get_balance`), and whether what they asked for can be paid for. A member who is out is told whom to ask.
  Owners and admins see the amount turn amber, and a line under Generate, once it is low (`LOW_SHARE`).
- **An API key of the workspace's own can't share** what its members made, since there is no person behind it.
- **Connecting an agent asks which workspace it spends from.** Only the person's own choices are offered, and the server
  checks the answer. Once the person leaves that workspace, the agent is refused and told why (`workspace_left`).
- **Two tabs.** Studio says which workspace its page was opened in with each request (`Livepeer-Workspace`), and the API
  refuses one from a page whose person has since switched (`workspace_changed`), before anything is spent. The page then
  offers to go on in the workspace now in use.

### 11.11 The fourth step, under way (2 January 2027)

**Who is in a workspace is kept by the instance** (`apps/web/lib/workspace-store/postgres.ts`), behind the provider
interface's `workspaces`, since Clearinghouse Batteries has accounts and no people.

**A generation is paid for by the workspace it was made in** (`payerOf`, `packages/api-client/src/generation/store.ts`):
its engine key, and what is given back when it fails. It is followed only by whoever asked for it.

**Who started each job is kept too** (`workspace_jobs`, `packages/api-client/src/workspace-jobs.ts`), with what it was
quoted at and then the engine's final figure. That is what each person has used, and what their limit for a calendar month
is held against. What has no price first, such as an answer in Chat, is let in while something is left.

**A live instance uses all of this with `WORKSPACES=1`**, which is off and stays off until the rest is done
(`apps/web/lib/workspace-store/index.ts`). The payment provider still has accounts and no people, and `withWorkspaces` adds
the instance's own to it. Each workspace is an account at the engine with its own key, made with nothing in it: only people
are given something to start with. The first of the team's own is opened once, with whoever owns the instance.

**An invitation for an address comes up by itself only once the sign-in says the address is theirs** (`email_verified`).
Where it doesn't say, they join with the link they were sent.

**Deleting an account takes their own workspaces with it**, and is refused while anyone else is in one they own. What they
never shared in other workspaces goes too: files, what they asked for and chats. What they shared there stays. Characters are
a person's own work under their name, so all of theirs go.

**What is shared is kept in the database**: `shared_at` on a file and `shared` on a character. Only who made something can
share it or take it back. A character belongs to the workspace it was made in, and is its maker's to change only there.

**A key belongs to whoever pays.** In someone's own workspace, and in the team's, it is the person's: it acts as them, counts
toward their limit, and stops when they leave. In anyone else's it is the workspace's, with nobody behind it: every owner
and admin sees it, it works on after its maker leaves, and it sees only what was shared and what such keys made.

**A person's limit is set where they are managed**: in Settings, People for a customer's workspace, by its owner or an
admin, and on the workspace's page in the console for the team's own. Their row then says how much of it they have spent
this month. The owner has none, and becoming the owner takes it away. They see what they have left of it beside
the workspace in their menu (`limit_left` in `list_accounts`), and never what the workspace has (the owner, 1 January 2027). At the limit, Create says so and whom to ask.

Still to do: the paid test. Sample data keeps the same rules in memory.

### 11.12 Tried with everything on (2 January 2027)

`WORKSPACES=1` on a development server, against a stand-in for the engine that answers balances, keys and accounts and
runs nothing. Two people signed in: one made a workspace, invited the other by link, and both switched between theirs; an
owner added money to the team's. What it turned up, now fixed:

- **The team's workspace was listed under Customers, and what it used would have counted as sales.** An account a
  workspace was made with (`isMadeWorkspace`) is no person's, and `teamAccounts` says which accounts sold nothing.
- **Its account wasn't open until someone worked in it,** so the console couldn't say what it held or add to it.
- **A workspace's page said nothing had been made in it,** because the clearinghouse can't list an account's jobs. The
  list is left out there. Each person's jobs are counted beside their name, and Jobs has them all.
- **Every teammate would have been a customer,** since everyone has a workspace of their own. One is listed only once
  they have spent in theirs or share a customer's.

Not tried: a paid job on a live engine.
