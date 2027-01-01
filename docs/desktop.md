# Livepeer Studio on a computer

`apps/desktop` is Studio as an app of its own, in Electron. It runs a gateway of its own, console included,
or opens one that runs somewhere else (`docs/any-gateway.md`). The owner asked for both on 29 December 2026. **Its own gateway is on
sample data for now**: the programs that find GPUs and pay them (`packages/network`) aren't in the app yet.

The owner's rule, 1 January 2027: this is the Studio, console and gateway we have, in a desktop app. New code here starts them, stops them and
shows them, and nothing more.

## Its own gateway

- The app starts the same two servers as the instance's image, built the same way: the gateway's (`apps/web`) and Studio (`apps/studio`), each in a process
  of its own. There is no Docker. The database is the one the gateway runs inside itself, and it and every file are kept in the app's own folder.
- **One person, so nobody is asked to sign in.** On sample data the app uses the test sign-in, as the owner.
- **Studio and the console share one window.** Gateway console is in the menu under the person's name, as on the web. Back to Studio is at the top of the
  console's sidebar and goes to where they were. Command-1 and Command-2 do the same. Holding Command on a link opens a second window.
- **Other programs on the computer can use its API** at `http://localhost:47100`, with a key made in it. If another program has that port
  when the app starts, the app works and its API can't be reached.
- **Gateway** in the menu bar changes between this one and one somewhere else. Someone new starts on this one. Someone who had the app before it could run a gateway stays
  with theirs until they choose.

## A gateway somewhere else

- The app starts Studio's server alone, told that people choose the gateway, and opens a window on it. There is no second copy of Studio's screens.
- **The window's address never changes**: `http://localhost:47100`. Who is signed in, chats and memories are kept in the window by address.
  If another program has the port, the window alone is told where the address leads.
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

- With a gateway somewhere else, Studio's server takes requests from the app's window only, by a key made for each run (`DESKTOP_KEY`). Other programs and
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
corepack pnpm --filter @livepeer/desktop build     # both servers, then the app. `node scripts/build.ts --app` leaves the servers as they were
corepack pnpm --filter @livepeer/desktop start
corepack pnpm --filter @livepeer/desktop package   # into apps/desktop/release, for the computer it runs on
MOCK_ONLY=1 PORT=3100 DATA_DIR=/tmp/gateway node apps/desktop/dist/gateway/apps/web/start.mjs   # another gateway, to connect to at localhost:3100
corepack pnpm --filter @livepeer/desktop try       # goes through all of it and takes pictures
```

The Desktop workflow does the same on Linux and on a Mac, and keeps the Mac app and the pictures for a week.

## Not here yet

- **Signing.** It needs an Apple Developer account. Until then a Mac warns about the app the first time, and it has to be allowed under
  System Settings, Privacy & Security. A new version may also ask to use the keychain, since a Mac can't tell it is the same app.
- **Updating itself.** That needs signing first.
- **Real videos on its own gateway.** That needs the payment programs inside the app, a sign-in for one person that no other program can use, and the
  console's own money screens (`docs/clearinghouse-setup.md`) started from the app. The clearinghouse needs a licence file before such an app is handed out.
- **Connecting an agent to its own gateway by signing in.** An agent opens the person's browser, where they aren't signed in to it. A key works.
- **Searching memories by meaning** on its own gateway. They are searched by their words, since the model isn't in the app.
- **Windows.** Nothing in this half stops it; it hasn't been built or tried.
- Invitation links and `livepeer:` links opening the app. An invitation can be pasted.
