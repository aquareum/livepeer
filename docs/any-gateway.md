# Studio for any gateway

One Studio, at an address of its own, that opens whichever instance a person uses. People never see the word instance:
Studio calls it a **gateway**, "the service your account is with". The owner approved the design and the build on
28 December 2026. The Studio beside an instance is unchanged except for how it asks someone to sign in.

`docs/studio-as-an-app.md` says what Studio is. This page is only about choosing where it connects.

## What people do

1. **Look around first.** Studio opens as a guest on a gateway it starts with. Pressing the arrow asks them to sign in,
   in a window over the page. Their words stay there, and are sent by themselves once they are in.
2. **Gateway provider.** The same window shows a list: gateways open to anyone, then an address or an invitation, then how to run one. An address or an invitation is typed there too, and leads to the ways to sign in at that gateway.
3. **Connect to an address.** Studio checks it, says whose it is, and signs them in there.
4. **Use more than one.** Gateway, the last tab in Settings, says which one is in use, switches to another, and adds or removes one. With more than one, the account menu has a row that opens it. Each has its own sign-in. One is used at a time, and nothing is shared between them.
5. **Carry on when it stops answering.** The words are kept in the browser and Studio keeps asking.
6. **An owner lets Studio in once,** with Allow, on their own gateway.

## Settings

| Where | Variable | What it does |
|---|---|---|
| Studio | `ANY_GATEWAY=1` | People choose the gateway. Needs `APP_URL` and `APP_SECRET` |
| Studio | `LIVEPEER_URL` | With it, the gateway a new visitor starts on. Without it they start at "Connect to a gateway" |
| Studio | `GATEWAYS` | Gateways open to anyone: `[{"url":"https://…","price":"Free to start","recommended":true}]`. Its owner has to have asked. `terms` and `privacy` may be added, as https addresses, and are linked from the small "i". Empty, there is no list |
| Instance | `HOSTED_STUDIO_URL` | The Studio an owner may let in with Allow. Empty, there is none |

No hosted Studio exists yet and its address isn't decided, so both are off by default.

## How it is kept safe

- **Studio's server calls addresses strangers type.** It calls `https` by name only, checks every address the name has
  for each connection, follows no redirect, waits 10 seconds to read something and 2 minutes for anything else, and reads at most 8 MB (`apps/studio/lib/gateway/call.ts`). Only a
  Studio that itself runs on someone's own computer may call that computer.
- **A sign-in belongs to one gateway.** It is sealed with that gateway's address, in a cookie of its own, and is never sent
  anywhere else. The gateway in use is sealed too, so a page can't be made to use one that wasn't checked.
- **A gateway can lie about anything it says.** Its id for a person is kept together with its address, so it can't be given another
  gateway's conversations or memories from the browser. It can only send people to its own pages.
- **Words are sent by themselves only for whoever pressed the arrow.** They wait in that one tab (`sessionStorage`) for
  15 minutes, and only when what the person has left covers the price. No link or other site can put words there.
- **An owner lets in one address.** Allow offers the exact address in `HOSTED_STUDIO_URL` and no other, to someone who may
  manage keys and signed in lately. It adds a line under Your apps, and removing that undoes it.
- **A hosted Studio's server passes on** each person's sign-in, name, email, prompts and library list. It keeps none of them.

## Screens

| Address | What it is |
|---|---|
| `/studio` | Home. A guest is asked to sign in, in a window over it. `?sign-in=<page>` opens it asking, and goes on to that page |
| `/studio/gateway` | An address or invitation, or the gateways this browser has used. `?new=1` goes straight to an address. `?to=&notice=` is where a sign-in that wasn't let in comes back to |
| `/studio/settings/gateway` | The gateway in use and the others this browser knows. It needs the gateway to answer, so while it doesn't, the account menu's Gateway row opens `/studio/gateway`, and the page that says it is offline has "Use another gateway" |
| Any page while the gateway doesn't answer | "Acme isn't answering", from `app/error.tsx`. It asks again until it does, then opens the page |
| `/connect/studio` on the gateway | Allow, for an owner |

In a Studio with one gateway there is no list, no Gateway row in the account menu or tab in Settings, and no `/studio/gateway`. Home still asks in its window.

To see all of it on sample data, start two instances with `MOCK_ONLY=1` and `HOSTED_STUDIO_URL=http://localhost:3400` on
different ports, press Allow on each at `/connect/studio`, and start Studio on 3400 with `ANY_GATEWAY=1`, `LIVEPEER_URL`
set to the first and `APP_URL=http://localhost:3400`. Two on one computer share cookies, so signing in to the second may
say you were signed out of it.

## How signing in works

`/connect/approve` takes three things more from an app an owner trusts:

- `login_method`: which button was pressed. Google and the like go straight there. Email and passkeys open the gateway's
  own page, because Studio never handles a password. A name the gateway doesn't offer is ignored.
- `invitation`: the token from an invitation's link, so a new person can join a gateway that isn't open.
- An answer, `invitation_required`, for someone who signed in and has no account and no invitation. Studio says they need one.

`POST /api/oauth/register` answers `trusted`, so Studio can say an owner hasn't let it in before anyone signs in.

## Not here

Pasting an API key into Studio, a gateway on someone's home network (they use its own Studio, or the desktop
app, `docs/desktop.md`), and moving what a browser kept at an old address.
