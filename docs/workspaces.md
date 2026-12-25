# Workspaces: plan

Status: **approved by the project owner on 23 November 2026. The first build (section 8, slices 1 to 5) is
done on mocked data: the web user app and the web operator console.** Section 9 says what was built and where
it differs from the plan. **Section 10, agreed on 25 December 2026, is the plan from here and isn't built.** It adds
instances that don't sell, and changes who makes keys, what happens to them when someone leaves, limits and
invitations. Where it differs from an earlier section, section 10 wins.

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
