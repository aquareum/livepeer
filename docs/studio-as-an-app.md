# Studio as a separate app

On 25 December 2026 the owner agreed to treat Studio as if another team had built it, and to start with a small test
app. Moving Studio itself is not decided. This records the direction, and what the test app found.

## Where this is going

Studio becomes its own app in this repository, using only the public API. The hosted one can have its own address.
Whoever runs their own instance still gets it by default from the same setup.

Today Studio and the console are one web app. Studio's pages call the server's own code through `apps/web/lib/api.ts`
and `apps/web/lib/actions.ts`. The phone apps already use only `/api/v1`, so much of what Studio needs is there.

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
| 10 | An app works only in the person's own account, never a workspace | Studio switches between them |
| 11 | A shared key takes 120 requests a minute for the whole app. Following one picture takes 24, so five people at once use it up | Nothing for Studio, whose people each have their own. Any app on a key has to ask rarely |

Moving Library, on 25 December 2026, found three more:

| # | Gap | What it means for Studio |
|---|---|---|
| 12 | The API doesn't say which capabilities convert or export something. That is worked out inside `apps/web` from rules and the operator's settings | The new Library has no "Convert or export" |
| 13 | Signing out of an app doesn't sign out of the instance, nor the other way round | After signing out of Studio, "Sign in" lets the same person straight back in, which is wrong on a shared computer |
| 14 | Light or dark is kept for each address | Someone who chose light on the instance gets dark in Studio until it can ask |

Found by reading, and not tried: Live's saved looks, destinations and stream health, character calls, buying credits,
changing plan and making a workspace have no operation in the API.

## Next

1. **Built: Library**, in `apps/studio`. It is the same screen as before, with everything it does going through the public
   API. The instance still serves its own at `/studio/library`, nothing links to the new one, and no setup starts it.
2. Close gaps 12 to 14, and 10 (workspaces), before anyone is sent to it.
3. Then decide on moving the rest, and how setup starts a second service.

Decided on 25 December 2026, and built: signing in to an app the owner runs, as Studio would be, skips the approval page, so a
person signs in to "Livepeer Studio" and is in it. No other app can sign people in.
