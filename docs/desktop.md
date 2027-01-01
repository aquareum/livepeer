# Livepeer Studio on a computer

`apps/desktop` is Studio as an app of its own, in Electron. This first version opens a gateway that runs somewhere else
(`docs/any-gateway.md`). Running its own gateway comes later. The owner asked for both on 29 December 2026, and for work on
the app to go on, on 1 January 2027. Starting with this half was our reading: the app is the same either way, and the clearinghouse's missing licence doesn't hold
this one up (`packages/network/README.md`).

## How it works

- The app starts Studio's own server (`apps/studio`, as it is built for any gateway) in a process of its own, on a free port on 127.0.0.1, and opens
  a window on it. There is no second copy of Studio's screens.
- **The window's address never changes**: `http://localhost:47100`. Who is signed in, chats and memories are kept in the window by address,
  and the real port is a different one each time. Nothing listens on 47100. The window alone is told where it leads.
- **Signing in happens in the person's usual browser**, where they are signed in to Google already and can see whose page
  it is. The gateway sends them back to `http://127.0.0.1:<port>/studio/signed-in`, where the app waits, and the app carries on.
- Any link that isn't Studio's (the console, a card payment, livepeer.org) opens in the browser too.
- The pointer stays an arrow over buttons, menus and Studio's own links, as in other apps on a computer. Links that open the browser show the hand.
- Files are at the gateway, which is another address, so the app saves them itself and asks where.

## What a gateway does with it

Every gateway that serves Studio takes the desktop app, and no owner has to allow it, as with the phone apps. It is known by its
return address (`apps/web/lib/agents/desktop-studio.ts`). Any program on a computer could use that address, so unlike the
gateway's own Studio it is never let straight in: **the gateway asks the person every time.** A gateway older than this doesn't know the
app, and Studio says it isn't allowed there yet.

It gets a session of its own, "Livepeer Studio on macOS" under Settings, Devices. Signing out of it there or in the app leaves the browser signed in.

Making an API key asks the person to confirm it is them unless they signed in lately, in their browser in the same way
(`docs/api-keys.md`, section 17).

## How it is kept safe

- Studio's server takes requests from the app's window only, by a key made for each run (`DESKTOP_KEY`). Other programs and
  web pages on the computer are refused.
- The address that waits for the browser takes one answer, to the sign-in that was last begun, and nothing at any other time.
- What seals the sign-in is made on the computer and kept by its keychain. The app carries no key or password of ours.
- Pages are sandboxed. They can ask the app for three things: to open the sign-in again, to give it up, and to save a file. Only the web is ever opened in
  the browser, never a file or another program.
- The packaged app can't be started as a plain Node program or told to take orders from a debugger for Node.

## Settings

The app gives these to Studio's server. Nobody sets them by hand.

| Variable | What it does |
|---|---|
| `SIGN_IN_RETURN` | Where a gateway sends people back to, in place of `/studio/callback` |
| `DESKTOP_WINDOW` | `mac` leaves a 28px strip at the top for the window's buttons. Anything else says only that this is the app |
| `DESKTOP_KEY` | What a request has to carry |

`LIVEPEER_URL` and `GATEWAYS` are passed on when they are set as the app starts. They are empty until it is decided which gateway a new person starts on.

## Working on it

```sh
corepack pnpm --filter @livepeer/desktop build     # Studio, then the app. `node scripts/build.ts --app` leaves Studio as it was
corepack pnpm --filter @livepeer/desktop start
corepack pnpm --filter @livepeer/desktop package   # into apps/desktop/release, for the computer it runs on
MOCK_ONLY=1 corepack pnpm dev                      # a gateway on sample data, to connect to at localhost:3100
corepack pnpm --filter @livepeer/desktop try       # goes through all of it and takes pictures
```

The Desktop workflow does the same on Linux and on a Mac, and keeps the Mac app and the pictures for a week.

## Not here yet

- **Signing.** It needs an Apple Developer account. Until then a Mac warns about the app the first time, and it has to be allowed under
  System Settings, Privacy & Security. A new version may also ask to use the keychain, since a Mac can't tell it is the same app.
- **Updating itself.** That needs signing first.
- **Its own gateway**, and a one-person way to sign in to it.
- **Windows.** Nothing in this half stops it; it hasn't been built or tried.
- Invitation links and `livepeer:` links opening the app. An invitation can be pasted.
