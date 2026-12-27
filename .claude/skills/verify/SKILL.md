---
name: verify
description: Check a change to the web app or console in a real browser on sample data. Runs the main flows, then captures screens in dark and light at desktop and phone width and reports what broke. Use after changing anything in apps/web or packages/ that someone can see or do, before saying it works, and before opening a pull request.
---

# Verify the web app and the console

Everything here runs on mocked data, so it needs no keys and costs nothing. Never point it at an instance with an
engine: a paid job needs the owner's yes first. The script refuses any instance that isn't `mock-only`.

## 1. Start the app

From the repository's root, in the background:

```bash
DATA_DIR="$PWD/.data/verify-db" MOCK_ONLY=1 corepack pnpm dev
```

- Run `corepack pnpm install` first in a fresh clone.
- `DATA_DIR` keeps what the flows make out of the developer's own local database.
- It is ready when `curl -sf http://localhost:3100/api/health` answers, with `"mode":"mock-only"`.
- Port 3100 may belong to another checkout. If it answers before you start, don't stop it: run
  `corepack pnpm dev` with `PORT=3101` added to the same variables, and give the script
  `--base http://localhost:3101`.
- If many screens fail with "Execution context was destroyed", the pages are reloading over a stale build cache. Stop the
  app, delete `apps/web/.next` and `apps/studio/.next`, and start it again before believing the result.
- Stop it when you are done, by the process you started.

## 2. Run the script

```bash
node .claude/skills/verify/scripts/verify.mjs
```

That takes about a minute: nineteen flows, then 29 screens in two themes and two sizes. While working on one screen,
name it:

```bash
node .claude/skills/verify/scripts/verify.mjs /studio/library "/console/jobs"
```

| Option | For |
|---|---|
| `--only flows`, `--only screens` | One half |
| `--as guest`, `user` or `operator` | Who looks at the paths given. Console pages default to the operator, the rest to a user |
| `--case owner`, `owner-app`, `merchant` or `merchant-app` | How the instance is run: selling or not, Studio on or off. Check each case a change behaves differently in. A page a case doesn't serve is reported as sent elsewhere or 404 |
| `--base`, `--out` | Another address; another folder for pictures |

It fails a screen that answers an error, goes somewhere else, logs an error, shows the wrong theme or is wider than
the window. It exits 1 if anything failed and 2 if it couldn't run.

With no Playwright, do the same by hand with the session's own browser tools: sign in at
`/auth/start?method=google&next=/studio` (a user) or `/auth/start?method=operator&next=/console` (the operator).

## 3. Look at the pictures

A pass means nothing broke, not that it looks right. Open the pictures in `.data/verify` for the screens you changed,
in both themes and sizes, and hold them against `docs/design-brief.md`: one ink action per view, green never on a
button or link, nothing cut off or crowded, real words.

## 4. Try what you changed

The script knows nothing about a new feature. Do the thing yourself in the browser: the normal path, then empty,
loading and error states, a guest, and a user where an operator was expected. If it is a main flow, add it to `FLOWS`
in the script; if it is a new page, add it to `SCREENS`.

## 5. Run the checks CI runs

```bash
corepack pnpm typecheck
```

```bash
MOCK_ONLY=1 corepack pnpm test
```

If `apps/web/lib/public-api` changed, run `corepack pnpm mobile:generate` and commit what it writes.

## 6. Say what you checked

Give the script's last line, attach the pictures that matter, and list what you did **not** check. This skill never
covers the iOS and Android apps, a live engine, real sign-in or a production build. A change to the phones needs a
simulator, or a finished run of the Mobile iOS and Mobile Android workflows. Don't call it verified while one is
still running.
