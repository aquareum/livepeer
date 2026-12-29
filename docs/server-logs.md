# What went wrong on the server

An Owner asks Chat "What went wrong?" or "Why are jobs stuck?" and is told, from what the instance's own programs wrote.
Nobody needs Docker, Railway or a terminal for it.

## 1. What can be read

| Program | Read | How |
|---|---|---|
| The console and Studio | Yes | `apps/web/start.mjs` keeps the end of it in its own memory |
| The engine | Yes | A helper starts it and stays beside it |
| Discovery, the list of GPU operators | Yes | The same helper |
| Payments, the wallet, the database, files, sign-in | No | Nothing is beside them |

Up to 2,000 lines or a megabyte of each, in memory only. A restart of the container clears it. In development nothing is
kept, and on sample data there is a sample.

## 2. The helper

`deploy/helper` is one small Go program with no dependencies: `livepeer-helper lpb serve` starts the engine, passes on
everything it writes and every signal it is sent, and ends with its exit code. It adds one address, `GET /log` on port
8079, which no host publishes. If it can't listen there, it says so and the engine runs on. With no `HELPER_APP_URL` it
gets out of the way entirely.

It is built into two images: `livepeer-engine`, which is the engine's own image unchanged with this in front of it, and
`livepeer-discovery`. Their tags name the helper's files too, so an update shows that they changed.

**Who it answers.** Only the console, with no key to share out. The console sends a ticket: which program it is for, a time 30
seconds off, and a signature made with `SESSION_SECRET`. The helper can't check that, so it asks the console, at the
address it was started with (`POST /api/server-logs/ticket`), whether the ticket is its own. Someone else on the private
network has no ticket, and one helper can't use its ticket on another.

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

The lines shown, three for each thing at most, are kept with the chat they were asked in.

## 4. Settings

| Variable | On | Says |
|---|---|---|
| `ENGINE_LOG_URL`, `DISCOVERY_LOG_URL` | the app | Where each helper answers. Unset: that log isn't read |
| `HELPER_APP_URL` | the engine and discovery | Whom the helper asks about a ticket |

Compose and `.railway/railway.ts` set them. An instance on Railway gets the helper with its next update of the engine and
discovery, which restarts both. Until then Chat reads the console's own log only.

## 5. Not known yet

- What discovery writes has not been seen from here. Its lines are read as `level=…`, JSON or plain words.
- Restarting a program from Chat comes next, and will use the same helper. The engine's will be offered only while no video
  is being made.
