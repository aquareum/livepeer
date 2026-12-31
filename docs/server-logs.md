# What went wrong on the server, and restarting it

An Owner asks Chat "What went wrong?" or "Why are jobs stuck?" and is told, from what the instance's own programs wrote.
They can restart the engine or discovery from the same chat. Nobody needs Docker, Railway or a terminal for it.

## 1. What can be read

| Program | Read | How |
|---|---|---|
| The console and Studio | Yes | `apps/web/start.mjs` keeps the end of it in its own memory |
| The engine | Yes | A helper starts it and stays beside it |
| Discovery, the list of GPU operators | Yes | The same helper |
| Payments, the wallet, the database, files, sign-in | No | Nothing is beside them |

Up to 2,000 lines or a megabyte of each, in memory only. A restart of the container clears it; a restart asked for in Chat doesn't. In development nothing is
kept, and on sample data there is a sample.

## 2. The helper

`deploy/helper` is one small Go program with no dependencies: `livepeer-helper lpb serve` starts the engine, passes on
everything it writes and every signal it is sent, and ends with its exit code. It adds two addresses, `GET /log` and `POST /restart` (section 5), on port
8079, which no host publishes. If it can't listen there, it says so and the engine runs on. With no `HELPER_APP_URL` it
gets out of the way entirely.

It is built into two images: `livepeer-engine`, which is the engine's own image unchanged with this in front of it, and
`livepeer-discovery`. Their tags name the helper's files too, so an update shows that they changed. Discovery's
also names its list of GPU operators, so a new list restarts discovery and leaves the engine alone.

**Who it answers.** Only the console, with no key to share out. The console sends a ticket: which program it is for, whether it is to read
the log or to restart, a time 30 seconds off, and a signature made with `SESSION_SECRET`. The helper can't check that, so it asks the console, at the
address it was started with (`POST /api/server-logs/ticket`), whether the ticket is its own. Someone else on the private
network has no ticket, and one helper can't use its ticket on another, or a ticket to read as one to restart.

There is no Railway key in this, because the smallest one Railway has can read the wallet's keys, and no Docker socket,
because whoever has that has the server.

## 3. From lines to an answer

`packages/api-client/src/operator/server-logs.ts`:

1. Reads each line: the engine's JSON, `level=error msg="…"`, or plain words. For the console, whatever went to its error
   stream.
2. Keeps what says something went wrong in the last 24 hours, and leaves out the engine's warnings that are ordinary.
3. Takes out keys, passwords, email addresses, prompts, and all of an address but its host (`cleaned`). A filter can miss
   something, which is one reason this is for Owners only.
4. Counts the same thing once. The engine's own event names say what most of them mean (`KNOWN`). Any other is shown as it
   was written.

**No language model is shown any of it, or asked.** The lookup is `unseen`: our own words are the whole answer, and they never
repeat a line we don't know, since a chat's earlier answers are read back to the model. It also means this still
answers when the engine is down, which the language model runs on.

A line of that list's that gives no reason under a name we know is shown with its other fields, cleaned the same way. The
engine's aren't, since they may be about people. The same words are
shown once, however often they were written.

The list of GPU operators asks each of them again every half minute, so one that doesn't answer is written down over and
over, by its place in the list. The app is given the same list (`GPU_OPERATORS`, set by `.railway/railway.ts` and
`./livepeer`), so Chat names each and says why. It comes after anything wrong here, says that the others still work, and
offers no restart, which would only ask once more.

The lines shown, three for each thing at most, are kept with the chat they were asked in.

## 4. Settings

| Variable | On | Says |
|---|---|---|
| `ENGINE_LOG_URL`, `DISCOVERY_LOG_URL` | the app | Where each helper answers. Unset: that log isn't read, and that program can't be restarted from Chat |
| `HELPER_APP_URL` | the engine and discovery | Whom the helper asks about a ticket |

Compose and `.railway/railway.ts` set them. An instance on Railway gets the helper with its next update of the engine and
discovery, which restarts both. Until then Chat reads the console's own log only.

## 5. Restarting

"Restart the engine", or the line under a trouble that is still happening. Chat shows what it means and waits for a yes.

| Program | From Chat | Why |
|---|---|---|
| The engine | Yes, while no video is being made | A restart ends every video in progress |
| Discovery | Yes, at any time | The engine keeps the list it has |
| The console and Studio | No | Chat would go down with it, and couldn't say how it went |
| Payments, the wallet, the database, files, sign-in | No | Nothing is beside them, and Chat never touches the wallet |

- **Who.** Owners only (`restart_server`), with a recent sign-in, and it is written in Activity. Someone else can send it to
  the owners. An agent can't propose it.
- **While no video is being made.** `countUnderWay` asks the engine for its running jobs and its open sessions, since most
  videos are made in sessions, which the engine's own count of running jobs leaves out. It is asked when the
  restart is offered and again as it is made. If the engine doesn't answer, our own record of what was
  asked for in the last two hours and hasn't ended is used.
- **Not the same as an update.** A restart from Chat is refused while anything is being made, and an update holds new videos in line
  until nothing is (`docs/updates.md`, section 3).
- **What the helper does.** Asks the program to stop, waits 45 seconds, then ends it, and starts it again in the same
  container. It answers once the program is running, which is not yet proof that it is well. It refuses a second restart
  within three minutes. When the host itself stops the container, nothing is started again.

## 6. Not known yet

- A video asked for in the second between the last check and the restart would be lost. Finishing videos before a restart
  has its own issue (#365), and needs a change to the engine.

- What discovery writes has not been seen from here. Its lines are read as `level=…`, JSON or plain words.
- The helper has restarted a stand-in, not yet the real engine or discovery on a live instance.
