# Studio as a separate app

On 25 December 2026 the owner agreed to treat Studio as if another team had built it, and to start with a small test
app. Later that day the owner approved moving all of it. This records the direction, and what was found on the way.

## Where this is going

Studio becomes its own app in this repository, using only the public API. The hosted one can have its own address.
Whoever runs their own instance still gets it by default from the same setup.

Until 25 December 2026 Studio and the console were one web app, and Studio's pages called the server's own code. "How it
runs now" says what replaced that; the sections before it are how it got there.

## The test app

`apps/example` began as this: sign in, make a picture, see it in the library. It imports nothing from this repository.

It could not have been built before, because a web app had no way to sign a person in. An API key is one person's, the
phones' sign-in knows only the phone apps, and an agent's worked only at the MCP server. So the sign-in agents use now
also gives tokens for the API (`docs/agents.md`, "Apps").

On 25 December 2026 it became the ordinary case instead: an app with its own people, whose server uses an API key and who
never hear of Livepeer (the owner: "LivePeer is just the backend for their video inference"). The version that signed
people in with their account is `apps/example` at commit `911f354`, and is where a separate Studio's sign-in can start.

## What it found

| # | Gap | What it means for Studio |
|---|---|---|
| 1 | An app can't learn who signed in. `get_me` refuses it (`account_required`) | **Closed for an app an owner trusts.** Still no picture |
| 2 | The approval page is written for agents: it asks for a monthly limit and starts it at $5 | **Closed for an app an owner trusts**: no page and no limit |
| 3 | With a limit, an app can't use chat, since its price is known only afterwards | **Closed for an app an owner trusts** |
| 4 | An app registers itself, and its name is only its own word. An owner can now name one they trust, by its return address (`docs/agents.md`). Its id is new each time its server starts, so someone who signs in again is listed twice on Connect | Two rows for one app until it keeps its id |
| 5 | An app is listed among agents on Connect, and refusals say "this agent" | Wording, and a place to see connected apps |
| 6 | Sign-in for apps needs the MCP server on, because Connect is where a person disconnects one | An API-only instance can't have a separate Studio |
| 7 | A file's address comes back without its site (`/api/media/…`). MCP already makes it whole | Every app has to know to add it |
| 8 | On sample data a new picture has no file, only colours in a field called `artwork` | A team trying the API can't tell whether pictures work |
| 9 | There is no published client or types. The app wrote its own by hand | Every team repeats this |
| 10 | An app works only in the person's own account, never a workspace | **Closed for an app the owner runs**: `switch_account`, and an operation for everything a workspace's people can do |
| 11 | A shared key takes 120 requests a minute for the whole app. Following one picture takes 24, so five people at once use it up | Nothing for Studio, whose people each have their own. Any app on a key has to ask rarely |

Moving Library, on 25 December 2026, found three more:

| # | Gap | What it means for Studio |
|---|---|---|
| 12 | The API doesn't say which capabilities convert or export something. That is worked out inside `apps/web` from rules and the operator's settings | **Closed**: `list_capabilities` takes a `place` |
| 13 | Signing out of an app doesn't sign out of the instance, nor the other way round | After signing out of Studio, "Sign in" lets the same person straight back in, which is wrong on a shared computer. **Closed**: they are one sign-in (`docs/web-sessions.md`, W8) |
| 14 | Light or dark is kept for each address | Someone who chose light on the instance gets dark in Studio until it can ask |

Found by reading: Live's saved looks, destinations and stream health, character calls, buying credits, changing plan and
running a workspace had no operation in the API. Each has one now. They are for a signed-in person's own app: no agent is
offered them, and an API key can't buy, change a plan or touch a workspace.

An app the owner runs works while the API is off for everyone else, as the phone apps do, as long as Studio is on.

## How it runs now

`apps/studio` has every Studio page, on `/api/v1` alone. `lib/apart.test.ts` fails if it takes anything from the instance
but how things look and the API's types.

An instance passes `/studio` on to it (`apps/web/lib/studio-app.ts`). People open Studio where it always was, and see one
site. The API pages, invitations, sign-in and the console stay with the instance.

| | Beside the instance (the default) | Somewhere else |
|---|---|---|
| Who starts it | `apps/web/start.mjs`, in the image and in `pnpm dev` | You do, from `apps/studio` |
| Settings | None. It works out its addresses from what the instance passes on | On Studio: `LIVEPEER_URL`, `APP_URL`, `APP_SECRET`. On the instance, `STUDIO_URL` if it should pass `/studio` on |
| Letting it sign people in | Built in, and not in the console's list | Built in at the instance's address. At its own, add it to "Your apps" on the console's API page |
| Chats and memories kept in a browser | Still there, since the address is the same | Left behind if the address people open changes |

Beside the instance it is a process of its own. It is given no credential, database address or config the instance holds,
never receives the instance's cookies, and only this machine can reach it. If it stops it is started again, and the console
and the API go on meanwhile.

Someone in a workspace is in it in both. Switching in Studio switches the instance's pages in that browser, and the other way
round, so a key made on the API page belongs to the account Studio shows. Another app an owner runs keeps its own.

## Next

For a Studio people open at an address of its own: files on the instance's own disk are refused to another site's pages,
and what a browser kept at the old address needs a way across.

## Decided

On 25 December 2026, and built: signing in to an app the owner runs, as Studio is, skips the approval page, so a person
signs in to "Livepeer Studio" and is in it. No other app can sign people in.
