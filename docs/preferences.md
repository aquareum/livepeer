# Preferences that are kept

Approved on 5 December 2026, P1 to P16 as recommended. Built and live on the hosted instance the same day.
What is built is recorded at the end.

## Why

On an instance that runs on the network, a person's preferences are still sample data. `getPreferences` and
`updatePreferences` are mocks that keep what a person set in one process's memory, so every deploy puts
everyone back to the defaults and a phone never sees what was set on the web. Two of those settings matter.
Asking before spending comes back on by itself, and an age confirmation is lost. Four other settings on the
page do nothing at all. This plan keeps a person's preferences in the instance's database, makes each one
that stays do what it says, and removes the ones that don't.

Section 2 lists the decisions that are the project owner's. Each has a recommendation, and the rest of the
plan assumes them.

## 1. What is true today

### 1.1 What the preferences are

Read from `Preferences` in `packages/api-client/src/types.ts`, the mock in
`packages/api-client/src/mock/account.ts`, Settings ▸ General on the web
(`packages/user-app/src/settings/general.tsx`), Settings ▸ Preferences on both phones, and a search for
every place each field is read.

| Preference | Default | Where it is shown | What it does today |
| --- | --- | --- | --- |
| Theme (dark, light, system) | dark on the web, system on phones | Web General and the account menu, both phones' account tray | Works. Kept on the device (`localStorage`, `@AppStorage`, `SharedPreferences`). Never part of `Preferences`. |
| `confirmBeforeSpending` | on | Web, iOS, Android | Works. In chat the agent prices a video and waits for a yes before it starts (`mock/conversations.ts`, `agent.confirm`). Read from the mock's memory on the live instance too (`index.ts`, line 608). |
| `ageConfirmed`, `adultContent` | off, off | Web, and only when the instance offers adult content. Phones show On or Off and cannot change it (`web_only`). | Works on the web. `adultContent()` in `apps/web/lib/content.ts` shows a character marked for adults only when the instance offers it and the person confirmed their age and switched it on. `/api/v1` never returns such a character to anyone. |
| `defaultAspect`, `defaultDuration` | 16:9, 5 s | Web, iOS, Android | **Nothing.** Every composer starts at 16:9 and 5 seconds, written into `home-screen.tsx`, `chat-screen.tsx`, `studio-screen.tsx` and both phones' models. |
| `enterSends` | on | Web | **Nothing.** The composer always sends on Enter and adds a line on Shift Enter (`home/composer.tsx`, line 196). |
| `saveChats` | on | Web, iOS, Android | **Nothing.** Whether a conversation is kept is the instance's `privacy.retainChats` alone. The switch says "Off, new conversations disappear when you close them", and that is not true. |
| `completionNotifications` | on | Web | **Nothing.** The web asks for no notification permission and the phones have no notifications for users, only an operator's alerts. |

Nothing else in the product is a preference. The model picked in a composer is part of that request and is
not remembered. Name and email are the identity provider's and are not edited here. Signed-in phones are
`list_devices`. The blocks a person placed on characters are already kept, in `character_blocks`.

### 1.2 Where they are kept

- `readStoredPreferences` and `updateStoredPreferences` keep a `Map` by user id in the process's memory.
  `packages/api-client/src/data-sources.ts` marks both functions `mock`, and `docs/data-sources.md` says
  "Needs the instance database". The instance has had one since 24 November 2026.
- `deleteAccount` forgets a person's generations, files and characters. It does not touch preferences,
  which only goes unnoticed because they vanish at the next deploy anyway.
- `docs/workspaces.md` already settles whose they are. Preferences belong to the person and follow them
  into every account.

### 1.3 The public API

`get_preferences` (`GET /preferences`) and `update_preferences` (`PATCH /preferences`) exist and both phones
use them. `update_preferences` ignores a field it doesn't know and a value it doesn't accept, and answers 200
either way, so a caller that sends a length of 7 seconds is told nothing. It refuses the two adult content
fields from a phone's session.

### 1.4 What the instance gives a preference to stand on

- Postgres with numbered migrations in `packages/db/migrations` (the last on `main` is `0016`), and the
  store pattern API keys and characters use. A store interface in the API client, a Postgres implementation
  in `apps/web/lib`, a contract test run against PGlite, and no store in mock-only mode.
- `get_instance` tells every client whether the instance offers adult content, and `get_privacy` says
  whether it keeps conversations.

## 2. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| P1 | Which preferences follow the person, and which stay on the device? | Asking before spending, default shape, default length, Enter sends, the age confirmation and adult content follow the person. Theme stays on the device, as it is on all three clients today. It has to be known before the first paint and before sign-in, a guest has one, and people do keep a phone on system and a desktop on dark. |
| P2 | What happens to the four that do nothing? | Make three of them work and remove two switches. Default shape and default length start every composer (P6). Enter sends is read by the web composer. "Save my conversations" and "Tell me when a render finishes" are removed from the web, both phones and the API (P3, P4). |
| P3 | "Save my conversations" | Remove it. It is a privacy claim that isn't true, which is the worst kind of dead switch. Doing it properly means a conversation that expires by its owner's choice on an instance that keeps the rest, which touches the conversation store and its sweep, and belongs in a plan about conversations. Settings ▸ Privacy already says plainly what the instance keeps. |
| P4 | "Tell me when a render finishes" | Remove it. There is nothing to send one with. Notifications for users are in `docs/mobile/plan.md` as later work, and the switch comes back with them. |
| P5 | Where are they kept, and in what shape? | One table in the instance's Postgres, `preferences`, with `user_id` (the provider's opaque id) as its key, a `settings` jsonb document and `updated_at`. The document holds only what the person has changed. Defaults live in code and are filled in on read. Adding a preference later is a default in code and no migration, and changing a default reaches everyone who never chose. No name, email or any other profile field goes in it. |
| P6 | How do the instance's own settings bound a person's choice? | The instance always wins, and the person's choice is kept underneath. Adult content shows only while the instance offers it. If the operator withdraws it, nothing adult is shown, the person's switch and age confirmation stay stored, and they apply again if it is offered again. Default shape and length apply only where the chosen model takes them. A model that has no 9:16 starts at its own first shape, as now. There are no per-instance defaults for people's preferences in this plan. A new instance setting for that would be a config schema change with nobody asking for it. |
| P7 | Does any preference change what generation does or costs? | None changes the price of a job. Two change what gets started. With asking before spending off, the agent starts a video in chat without waiting, which is what the switch says. A default length of 10 or 15 seconds starts the composer on a longer and dearer video, and the composer shows the price before Generate as it does today. The defaults fill in a composer and nothing else. A request through an API key or MCP says what it wants, and the API's own defaults stay 16:9 and 5 seconds, so a script's result never depends on a switch in someone's browser. |
| P8 | The age confirmation | Keep when it was given, not only that it was. The stored document holds `ageConfirmedAt`, and the API still answers `ageConfirmed` true or false. The sheet already says "Confirming is recorded on your account", and a time is what a record is. It stays changeable on the web only. |
| P9 | A suspended account | Nothing happens to their preferences. They are private to the person, nobody else sees them, and a suspended person can run nothing for them to affect. They are as the person left them on resume. |
| P10 | A deleted account | The row is deleted with the account, in `deleteAccount`, beside generations, files and characters. That includes the age confirmation. The same call is behind `delete_account` on phones. |
| P11 | The public API | Keep the two operations and their paths. `Preferences` loses `saveChats` and `completionNotifications`. `update_preferences` starts refusing an unknown field or a value it doesn't accept with 400 and the field's name, in place of ignoring it. No new operation. |
| P12 | Removing two fields from an output the phones decode | Remove them outright in one change, with both apps regenerated and their switches removed in the same pull request. No build is in a store, so there is no old build to keep working. If that is wrong, say so and the fields stay in the output for one release, always true, and go in the next. |
| P13 | Two devices write at once | Last write wins for each setting. A change is sent as only the fields that changed, and the database merges them into the document in one statement, so a phone changing the length and a browser changing Enter sends at the same moment both keep. Two writes to the same setting leave the later one. No version number and no conflict screen. A device shows what it last read until it reads again, which the web does on every page and the phones do on opening Settings and on coming to the front. |
| P14 | When preferences can't be read | Fail to the careful side and keep the page working. Adult content is not shown. The agent asks before spending. Composers start at 16:9 and 5 seconds. Only Settings ▸ General itself shows an error, with a way to try again. |
| P15 | Mock-only mode | Unchanged. No store is handed to the API client, and preferences are the mock's, in memory, as characters and API keys are. Nothing made up goes into a database. |
| P16 | A guest | Has no preferences. Defaults apply, the theme is on their device, and Settings needs an account as it does now. |

## 3. The record

Migration `0018_preferences`.

| Table | Columns | Keys |
| --- | --- | --- |
| `preferences` | `user_id` text, `settings` jsonb, `updated_at` timestamptz | PK `user_id` |

No foreign key, as nowhere in this database points at a user. No `workspace_id`, because preferences are the
person's in every account. No row means every default.

The document is flat and holds only known keys.

```json
{ "confirmBeforeSpending": false, "defaultAspect": "9:16", "ageConfirmedAt": "2026-12-05T14:02:11Z", "adultContent": true }
```

Why a document and not columns. `docs/database.md` keeps JSON for things read whole and written whole and
never searched by field, and this is one. Nothing asks "who has adult content on". The cost of columns would
be a migration for every new switch.

Reading goes through one function that takes the stored document and gives back a whole `Preferences`. It
drops a key it doesn't know, replaces a value that is no longer allowed with the default, and fills in the
rest. So a document written by an older or newer release can never break a page, and removing a preference
later needs no migration either.

Writing is one statement.

```sql
INSERT INTO preferences (user_id, settings, updated_at) VALUES ($1, $2, now())
ON CONFLICT (user_id) DO UPDATE SET settings = preferences.settings || excluded.settings, updated_at = now()
RETURNING settings
```

The two rules that tie fields together are applied to the patch before it is written. Confirming an age
writes `ageConfirmedAt`. Withdrawing the confirmation removes it and writes `adultContent` false. Switching
adult content on without a confirmed age, in the stored document or in the same patch, is refused.

## 4. The API client

- `PreferenceStore` in `packages/api-client`, with `read(userId)`, `merge(userId, patch)` and
  `forget(userId)`, and a `preferences` option on `createApiClient` beside `characters` and `apiKeys`.
- `apps/web/lib/preferences` holds the Postgres store and its contract test against PGlite, and hands the
  store to `apiFor` unless the instance is mock-only.
- `getPreferences` and `updatePreferences` use the store when there is one and the mock when there isn't.
  The data-source map marks both `live`, with the same wording as characters. The dev badge on Settings ▸
  General then reads live on a network instance and mock in mock-only mode.
- The agent's `confirm` reads the same function, so asking before spending is the person's real choice.
- `deleteAccount` calls `forget`.
- `Preferences` becomes `ageConfirmed`, `adultContent`, `confirmBeforeSpending`, `enterSends`,
  `defaultAspect`, `defaultDuration`. The allowed values and the defaults live in one place in the API
  client, which the mock, the store's reader and `update_preferences` all use.

Every call that reads preferences is for the signed-in person's own id, taken from their session or device
session. An API key reads the preferences of the person who made it, as it does everything else of theirs.
No operator view reads or changes anyone's preferences.

## 5. Making the kept ones take effect

- **Default shape and length, web.** The pages for Home, Chat and the studio read preferences on the server
  and pass the two values to the composer as its starting value. The studio applies them only when the
  medium's model lists that shape or length, and otherwise starts as it does now. Changing the setting
  changes the next composer opened, never one already on screen.
- **Default shape and length, phones.** Home, a conversation and the studio start from `get_preferences`,
  read when the app comes to the front. Until it has answered, and if it fails, they start at 16:9 and 5
  seconds.
- **Enter sends.** The web composer takes it as a prop. Off, Enter adds a line and ⌘ Enter or Ctrl Enter
  sends, which is what the switch's hint already says. Phones don't have the setting and don't need it.
- **Adult content and asking before spending** already take effect and now survive.

## 6. Screens and states

Settings ▸ General on the web keeps its layout and loses two rows. Chat has one switch left, so "Enter sends
the message" moves under a "Composer" heading with default shape and default length, and "Ask before
spending credits in chat" stays under "Generating". Both phones' Preferences pages lose "Save my
conversations".

| State | Web | Phones |
| --- | --- | --- |
| Loading | The page is rendered on the server with the values in it, so there is none | The existing loading rows |
| Empty | No row means the defaults, shown as ordinary values. There is nothing to say about it | The same |
| A change fails to save | The control goes back and "That change didn't save. Try again." shows, as now | The existing error, with the control put back |
| The page can't read them | A short message and Try again, in place of switches that might be wrong | The existing error state with Retry |
| The instance doesn't offer adult content | The section is absent, as now | The row is absent, as now |

Screenshots of General and of a composer started from a non-default shape, in dark, light and at mobile
width, and both phones' Preferences pages in dark and light, reviewed against `docs/design-brief.md`. The
change to the page's grouping is logged in `docs/design-proposals.md`.

## 7. Slices

One pull request each, with tests, and `docs/data-sources.md`, `docs/ui-actions.md` and `docs/database.md`
kept current. Nothing is merged without asking, since a merge deploys to the live instance.

| # | Slice | Title | What is true at the end |
| --- | --- | --- | --- |
| 1 | **Remove what does nothing.** `saveChats` and `completionNotifications` leave the type, the mock, the web page, `operations.ts` and, after `corepack pnpm mobile:generate`, both phones' pages and tests. `update_preferences` refuses what it doesn't accept. | `fix(api)!: remove the two settings that did nothing` | Every switch a person can see is one the product acts on or is about to. No database change. |
| 2 | **Keep them.** The migration, `PreferenceStore`, the Postgres store and its contract test, the client option, the agent reading it, `forget` on account deletion, the age confirmation's time, the careful fallbacks of P14. | `feat(api): keep a person's preferences in the instance's database` | On a network instance a preference survives a deploy, a sign-out and a second device. Mock-only mode is as before. |
| 3 | **Web takes them up.** Default shape and length start the Home, Chat and studio composers, Enter sends is read by the composer, the General page is regrouped. | `feat(web): start composers from a person's default shape and length` | Changing a default on one browser changes the next composer on another. |
| 4 | **Phones take them up.** iOS first, then Android from the same behaviour. Composers start from the person's defaults, re-read on coming to the front. | `feat(mobile): start composers from a person's default shape and length` | The same on both phones, against a mock-only instance. |
| 5 | **Check on the live instance.** After slices 2 and 3 are merged with the owner's go-ahead. Change a preference, sign out and in, open a second browser, and record what was seen at the end of this document. Changing a preference on the live instance is asked for first, and no job is run. | `docs: record the live check of preferences` | Done as the task defines it. |

Tests, by slice.

- 1. `update_preferences` refuses an unknown field, a wrong type and a length of 7, and still refuses adult
  content from a phone. The operations test and the generated OpenAPI no longer list the two fields.
- 2. The store's contract test. No row reads as the defaults. A patch merges and leaves other fields alone.
  Two patches to different fields, run together, both keep. An unknown key and a value no longer allowed are
  ignored on read. `forget` removes the row. Adult content without a confirmed age is refused, and
  withdrawing the confirmation switches it off. In the client, the agent asks or doesn't by the stored
  value, asks when the store throws, `deleteAccount` forgets, and a mock-only client never touches a store.
- 3. A composer starts from the given defaults, the studio ignores a shape its model doesn't list, and Enter
  adds a line when Enter sends is off.
- 4. `SettingsTests` and `SettingsTest` lose the removed field. Each composer model starts from the fetched
  defaults and from 16:9 and 5 seconds when the fetch fails.

## 8. What this plan does not do

- No theme sync between devices (P1).
- No per-conversation or per-person choice about keeping conversations (P3), and no notifications (P4).
- No remembered model, no per-workspace preferences, no operator defaults for people's preferences, and no
  operator view of anyone's preferences.
- No name, email or other profile field in the database.
- Nothing about plans, usage or purchasing, and no change to the engine.

## 9. What is built

**Slice 1 (5 December 2026).** `saveChats` and `completionNotifications` are gone from `Preferences`, the
mock, Settings ▸ General on the web, `get_preferences`, `update_preferences` and both phones' Preferences
pages. The allowed values and the defaults are in `packages/api-client/src/preferences.ts`, which the mock,
the web page and the API share. `update_preferences` answers 400 with the code `invalid_preference` and the
setting's name for a setting there isn't or a value one can't take, and changes nothing in that request.
Preferences are still the mock's on every instance until slice 2.

**Slice 2 (5 December 2026).** The `preferences` table (migration `0018_preferences`), `PreferenceStore` with
a Postgres and a memory implementation held to one contract test, and `createPreferences`, which holds the
rules. `apiFor` hands it to the API client unless the instance is mock-only. The mock runs the same rules
over memory, so there is one implementation of them. `deleteAccount` forgets the row. Differences from the
sections above.

- Withdrawing an age confirmation writes `ageConfirmedAt: null` into the document. It does not remove the
  key, so a write stays a plain merge. Reading treats null and absent the same.
- Adult content also counts only with a confirmed age when the document is read, whatever it says. The
  refusal on writing reads the document first, and this closes the gap between that read and the write.
- Settings ▸ General shows `SettingsUnavailable` when preferences can't be read (design decision 188).
- Run locally on an instance that is not mock-only, over its own embedded Postgres. A shape and the asking
  switch were changed on the web, the server was restarted, the browser signed out and in, and a second
  browser signed in. Each read the changed values from `GET /api/v1/preferences`, and the page showed "Live
  data". The hosted instance is slice 5.

**Slice 3 (5 December 2026).** On the web, Home, a conversation and the studio read the person's
preferences on the server (`personalComposerDefaults`) and start their composer from them. A guest, and a
person whose preferences can't be read, start at 16:9 and 5 seconds with Enter sending, so no page fails to
open over a preference. The composer takes Enter sends as a prop and `sendsOn` decides each key press. ⌘ Enter
and Ctrl Enter send whichever way the setting is. Settings ▸ General is regrouped (design decision 189).
Differences from the sections above.

- In the studio the default shape and length start a video only. A picture still starts square and music at
  its shortest. Preferences are read with their defaults filled in, so an instance can't tell a person who
  chose 16:9 from one who never chose, and applying the shape to pictures would have moved everyone's
  pictures from square to 16:9.
- On Home the shape and length show once the request is a video, as before. They are already at the person's
  values when they appear, and the starters send them.
- Run locally. With 9:16 and 10 seconds chosen, Home and the video studio opened at 9:16 and 10 s, and the
  picture studio opened square. With Enter sends off, Enter added a line and Ctrl Enter sent the message.

**Slice 4 (5 December 2026).** On both phones the composer support object reads `get_preferences` on signing
in, each time the app comes to the front, and on leaving Settings. Home, a conversation and the video studio
start from what it read, and go back to it after a send. Until it has answered, for a guest, and when it
fails, they start at 16:9 and 5 seconds. A failed read later on keeps the last values read. Differences from
the sections above.

- A composer on screen follows a change only where the person hasn't moved it. A shape or length still at
  the old default takes the new one, and one the person picked stays. On a phone the composer is always on
  screen behind Settings, so "the next composer opened" has no meaning there.
- The studio rule is the web's. Only a video takes the defaults, and only a shape and length it lists.
- Enter sends stays a web setting. A phone's Return key adds a line and the send button sends.
- The mock kept preferences in a module variable, which Next's dev server holds twice, once for pages and
  once for the API. A change on a page was not what a phone read. The mock now keeps them in the one store per
  process the other mocks use. An instance with a database was never affected.
- The faint Shape and Length values seen on iOS in light during slice 1 were from switching the appearance
  with the screen open. Opened fresh in light they read clearly, and the screenshot is replaced.
- Run against a mock-only instance. 9:16 and 10 seconds set on the web opened the iOS studio at 9:16 and 10 s
  after the app came to the front. 1:1 set in the iOS app's Settings moved its studio to 1:1 on closing
  Settings, and the Android studio then opened at 1:1 and 10 s.

**Slice 5 (5 December 2026).** The four pull requests (134 to 137) were merged in order, and Railway deployed
`b793b07`, which ran migration `0018_preferences`. On the hosted instance afterwards:

- `/api/health` said the database was fine, and the published operations no longer list the two removed
  settings.
- Settings ▸ General showed Appearance, Composer and Generating, with 16:9, 5 s and asking on.
- Shape 9:16, length 10 s and asking off were chosen on that page. `GET /api/v1/preferences` gave them back,
  and the video studio opened at 9:16 and 10 s.
- After signing out (the API then answered `signed_out`) and signing in again with Google, the page and the
  API still had 9:16, 10 s and asking off.
- The three were then put back to 16:9, 5 s and asking on, which is how the account was found.

Not checked on the hosted instance. A second device, since the hosted instance has the phone apps switched
off and a second browser would need someone to sign in by hand. Both read the same row in the database, and
a second browser was checked locally in slice 2 and a second phone against a mock-only instance in slice 4.
