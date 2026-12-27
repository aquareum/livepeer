# Staying signed in on the web

Written 6 December 2026. The web session used to end eight hours after sign-in whatever the person was
doing, because the cookie carried a fixed end and nothing renewed it. The phone apps already stay signed in
for 90 days of use. This plan brings the web in line and keeps the console no easier to misuse than it was.

## Decisions

| # | Decision | Why |
| --- | --- | --- |
| W1 | A web session ends after **30 days without use**, for users and operators alike. Each use moves the end on. | Someone who comes back within a month never meets the sign-in page. A shared or forgotten browser still lapses. |
| W2 | The session is a **row in `browser_sessions`**. The cookie holds only a random token, stored as a keyed hash. The person's engine key is sealed in the row and no longer travels in the cookie. | A sealed cookie can't be taken back. A row can, which is what makes a month safe. |
| W3 | A session whose operator role is the **identity provider's word** ends 30 days after sign-in, used or not. | That word is read only at sign-in. The team list is read on every request and needs no such end. Same limit as an operator phone. |
| W4 | An operator **change** needs a sign-in from the last **8 hours**. Reading the console doesn't. The console says nothing about it while its operator reads. A change pressed with an older sign-in is kept, the operator confirms at the identity provider, and the change is carried out when they return (`docs/sign-in-keycloak.md`, "Asking again at the moment of a change"). At first this was one line across the console with a link to sign in again, which was replaced the same day. | Eight hours is what every change needed before, so nothing got weaker. Only the moment of asking moved, from "every morning" to "before the first change". |
| W5 | Signing in again replaces the browser's session instead of adding one. | One row per browser. |
| W6 | Sign-out, suspension and account deletion end the rows, so they take effect on the next request. | Before, a suspended person's cookie stayed good until it ran out. |
| W7 | Someone sent to sign in because their session lapsed is told so on the sign-in page. | "Why am I here" answered in one line. |
| W8 | Signing out of an app the owner runs, such as Studio, ends the browser's session too, and the other way round. The next sign-in after either asks the provider to ask again. | On a shared computer "Sign in" must not let the next person in as the last (25 December 2026). |

Built 6 December 2026 as decided, with migration `0020_browser_sessions`.

## Everyday changes don't ask (27 December 2026)

W4 asked before every operator change. The owner found it too often, so it now asks before what could do lasting harm,
as GitHub does. `needsRecentSignIn` in `apps/web/lib/auth/fresh.ts` is the one list, for the console and `/api/v1`.

| Doesn't ask | Still asks |
| --- | --- |
| Switch a model on or off | Prices, plans, credit, refunds, funding and billing |
| Cancel a job that is still waiting | Keys and trusted apps |
| Dismiss a report | Suspend or resume someone, invite people, and customers |
| Close what an agent on the team found | The team, its agents and phones |
| Approve an agent's proposal to do one of these | Settings, alert destinations, blocking a GPU operator |
| | Take down a character or delete a reported result, which can't be undone |

A new kind of change asks until someone adds it to the list. The 8 hours still count from the last sign-in.

## Browsers in Settings

Built 6 December 2026, with migration `0021_browser_session_labels`.

- Settings ▸ Devices lists the browsers a person is signed in on, most recently used first, above their
  phones. Each other browser has "Sign out", and "Sign out everywhere else" ends all but the one asking.
  The tab is now on every instance, since everyone has at least the browser they are looking at.
- A browser is named at sign-in from what it says of itself, as "Chrome on macOS" (`browserLabel`). Only
  that name is kept, never the header.
- The operations are `list_browser_sessions`, `revoke_browser_session` and `revoke_other_browser_sessions`.
  The phone apps don't show browsers yet.

## What is not in this slice

- **Longer sessions in Keycloak.** The app no longer leans on Keycloak's own session. By the time a web
  session lapses after 30 idle days the provider's has too, and a confirmation for the console asks for a new
  sign-in on purpose. Changing the realm would be a live change with nothing to show for it.

## How it works

- `lib/browser-sessions/` holds the store and the rules, shaped like `lib/devices/`. `lib/auth/session.ts`
  keeps its interface (`getSession`, `writeSession`, `clearSession`), so pages and actions are unchanged.
- Last-used is written at most once an hour, so most requests read one indexed row and write nothing.
- The cookie itself is long-lived. Whether it still opens anything is the row's decision alone.
- `requireOperator(action)` in `lib/operator/client.ts` and `runOperation` for a browser caller refuse a
  change on a stale sign-in, unless it is an everyday one.
- Cookies sealed the old way open nothing after the upgrade. Everyone signs in once more.
