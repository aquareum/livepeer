---
name: set-up-livepeer
description: Set up a Livepeer instance for someone, on their computer or online. Use when they ask to set up, install, try, run, host or deploy Livepeer, or their own video studio or video API with it.
---

# Set up Livepeer for someone

An instance is a whole video product of their own: a studio for making video, a console for running it, and an API and
MCP server. You start it from this repository. It begins on sample data, which needs no account, no key and no money.

Get them to something working first. Talk about servers, sign-in and money after they have seen it.

## Rules

- **Theirs to do, always:** creating accounts, accepting terms, paying, and typing or pasting a secret. Say exactly what
  you need, give them the page or the command, and wait.
- **Never print a secret or ask for one in chat.** That includes anything in `.env`.
- **Ask before you install anything** on their computer, and before you publish anything to the internet.
- **Nothing that costs money** without a yes to that thing at that price.
- After each step run its check. Don't go on until it passes, and don't say it works until it has.

## 1. Find out where it should run

If they didn't say, ask one question: "Do you want to try it on this computer, or put it online?" If they aren't sure,
start here. What they set up here can be done again online in the same steps.

| They want | Go to |
|---|---|
| To see it, or to build on it | Step 2, on this computer |
| It online for other people | [docs/agent-runbook.md](../../docs/agent-runbook.md). It has the steps in order, which are yours and which are theirs, and the check after each |

If you can't run commands, as in a chat app, say so. Give them the commands below one at a time and ask what they see.

## 2. Check what it needs

```bash
docker compose version
docker info --format '{{.ServerVersion}}'
node --version
git --version
```

It needs Docker running with the Compose plugin, and Node 22 or later. If something is missing, say what it is for and
ask before you install it. On a Mac or on Windows they install Docker Desktop and open it themselves, because it asks them to
accept its terms.

## 3. Get the code

If you aren't in a copy of this repository already, clone it from the address you read this at, into a new folder. Work
from its root.

## 4. Start it

```bash
./livepeer setup --preset full --mock-only --json
```

Tell them first that the first run builds everything and takes a few minutes. If they only want an API, with no studio,
use `--preset headless`. Running it again is safe.

It prints one line of JSON. `"ok":true` is success. Otherwise `exitCode` says what went wrong, and
[AGENTS.md](../../AGENTS.md) has the fix for each. The usual one is 5. Read its message: Docker isn't running, or the port is in use, and then `--port 3210` moves it.

Check:

```bash
./livepeer doctor --json
```

## 5. Show them

Give them two addresses, in this order, and say what each is:

1. **The owner's link**, `owner_invitation.url` in the output. It opens the console and makes them its owner. It has to
   come first, because a new instance lets in only people who were invited. It works once and for a limited time, so give
   it to them here and put it nowhere else. Setup prints it only the first time, even if that run failed later on. If
   you don't have it, run `./livepeer invite-operator --json` for another.
2. **The studio**, at `url`. Suggest they ask it for one short video of something they care about. With `headless` there
   is no studio, and the console is what they see.

Tell them plainly that this is sample data: what they make now shows how it works and isn't a real result. The sign-in
is a test one too, for this computer only.

## 6. Make it theirs

Ask what it should be called. Set `name` in `instance.config.json`, and `logo` if they have one, then run
`./livepeer setup --json` again. `packages/config/schema/instance.schema.json` has every setting.

## 7. Offer to connect yourself

The instance has a guide for agents at `<url>/skill.md`. Following it, you can make video through the instance when they
ask. Do it if they say yes.

## 8. Say what is next

In two or three lines, and only what they are likely to want:

- **Put it online:** a server and a domain of their own. Follow [docs/agent-runbook.md](../../docs/agent-runbook.md).
- **Make real video:** connect it to the network, where each job costs money. That is step A9 there, and they decide it.
- **Stop it:** `docker compose -f deploy/compose.yaml --env-file .env stop`. `./livepeer setup` starts it again, with everything still
  there.

Don't start any of these unasked. Don't delete the instance's volumes or `.env` unless they ask for exactly that: what
they made is in the volumes, and can't be read without that `.env`.
