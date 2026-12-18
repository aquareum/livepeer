# Memory kept on the device

Proposed on 6 December 2026. The owner chose to plan and build memory before the conversations switch the
same day, and slice 1 was built on the recommendations below. What is built is recorded at the end.

## Why

The agent starts every conversation knowing nothing about the person. Someone who always wants 9:16, shoots
on a handheld look, or is three shots into a series about the same lighthouse has to say so again each time.
Venice's Memoria (https://venice.ai/blog/venice-memoria-technical-overview) answers that by writing short
memories out of a person's conversations, keeping them in the person's own browser, and handing the few that
matter back to the model with each message. This plan builds the same thing for an instance.

It is a plan for memory. It is not the switch that stops an instance keeping conversations. Section 3 says
how the two relate, and section 12 says what that switch still needs.

Section 2 lists the decisions that are the project owner's. Each has a recommendation, and the rest of the
plan assumes them.

## 1. What is true today

Read on `main` at `1e197c6`. Nothing was run against an engine or the hosted instance for this plan.

### 1.1 Conversations

- The instance keeps every conversation in its database until the person deletes it, and there is no
  switch to stop that (`docs/architecture.md`, "Where conversations are kept", and decision 209).
- The web also keeps each conversation in the browser's IndexedDB (`packages/user-app/src/chat/device-chats.ts`),
  one set per person and account. Both phones do the same in files (`DeviceChats`).
- Every message carries the last 16 entries of the conversation (`historyOf`, `send_message`'s `history`),
  which the instance reads only when it no longer has the conversation.
- Nothing carries from one conversation to the next.

### 1.2 The agent

- The agent reads a conversation and decides what the latest message needs (`packages/api-client/src/agent/route.ts`).
  It answers in words, asks a question, or writes the prompt for a picture, a shot or a film.
- It is shown little. The last 8 turns, 600 characters of each, in a context of about 4,096 tokens with
  600 kept for its answer. Whatever memory adds has to fit beside that.
- It runs through the engine's `chat` capability with the person's own builder key. Whether chat is on
  offer is `get_chat_availability`.
- A character can be cast in a scene. Talking with a character in their own voice is not built
  (`docs/characters.md`, section 9).

### 1.3 Embeddings

- The engine's capability list has `embeddings`, with one profile in the release that was read
  (`docs/research/capabilities-and-discovery.md`). Nobody has checked that an operator serves it, which
  model it is, how long its vectors are or what it costs. The app has never called it.

### 1.4 What Venice's post says, and what it leaves out

- A memory is a short summary with a 1,024-number embedding squeezed to one byte a number, keyword tokens,
  an importance from 1 to 10, where it came from and two timestamps. It lives in IndexedDB.
- After every third reply, the last five messages from each side go to a model that writes the summary and
  scores it.
- Recall is a search by meaning and a search by keyword, merged by rank, with short queries leaning on
  keywords.
- There is one pool for chat and one per character. Uploaded documents are chunked into the same store.
- Their servers write the summaries and make the embeddings. The claim is that nothing is stored there, not
  that nothing is seen.
- There is no sync between devices and memories are not in their backups.
- The post names no model, no index settings and no numbers for how many memories come back. It says
  embeddings are salted with something derived from the person's encryption key and does not say what that
  does or where the key lives. It gives the importance scale in both directions.

So the shape is clear and the details are ours to choose.

## 2. Decisions for the project owner

| # | Question | Recommendation |
| --- | --- | --- |
| M1 | Where do memories live? | On the device, as Venice does it. The instance never stores one. Section 3 has the honest cost of this and the alternative, which is to keep them in the instance's database. |
| M2 | Is this the off switch for conversations? | No. This plan adds memory and leaves conversations as they are. Conversations kept in the browser alone, as the default with keeping them as the operator's choice, get their own plan afterwards (section 12). Memory comes first because it is useful by itself and because a conversation that exists on one device needs it more, not less. |
| M3 | Which clients, in what order? | The web first, in four slices. Then iOS, then Android, each with its own store and search and the same three API operations. A phone has no memory until its slice is built. |
| M4 | How many pools? | One per person and account on each device, keyed the way device chats are, so what is learned in a workspace stays in it. A memory records the character that was cast when it was made. There are no separate pools per character until talking in character exists. |
| M5 | What makes a memory? | After every third reply from the agent, the device sends the last five messages from each side to a new operation, `extract_memories`, which answers with zero or more short memories and an importance for each. A person can also write one by hand. Section 5 has the rules. |
| M6 | What is worth remembering here? | What helps make the next thing. Taste in look, lens, light and pace. Shapes and lengths they keep choosing. Projects and series in progress. Names of characters and places in their work. What they said they dislike. Never a one-off prompt. Never the person's own name, or anything else that says who they are, because a memory travels to a GPU operator with a job and identity is removed from every job. Never health, money, politics, religion, sexuality, addresses or anything that reads as a secret. The extraction instructions say so. |
| M7 | Where are embeddings made? | By the instance, with a small model that runs inside the web app's own process. Decided with the owner on 6 December 2026. This is what Venice does, where the party that makes the vector is the party that already handles the chat. The instance sees nothing it doesn't already see, every client gets vectors through `embed_texts`, and no operator on the network has to serve anything. Section 6a has the design, what was considered and what is measured. |
| M8 | How is a memory found? | Search by meaning and by keyword on the device, merged by rank, as Venice describes. At a few thousand memories a plain scan is fast enough, so there is no index library. Up to two standing memories, the most important ones, go with every message, and search fills the rest of the five. Section 6 has the numbers. |
| M9 | How do memories reach the agent? | `create_conversation` and `send_message` take a `memories` field, as they take `history`. The instance puts them in the agent's instructions for that turn and writes them nowhere. At most five, 200 characters each. |
| M10 | Who pays? | The person, from their credits, as for a chat reply. Extraction is one small chat call every third reply and embedding is smaller. Slice 1 measures both on mocks and prices them from the engine's offerings before anything runs live, and the Settings page says what memory costs in plain words. If the measured cost is more than a few percent of a reply, come back to this row. |
| M11 | Is it on by default? | Yes, wherever chat is available, with a first-run line in the conversation the first time a memory is made, saying what was remembered and where to manage it. It is a kept preference, `memory`, so it follows the person, because it changes what the instance is asked to do on their behalf. The memories themselves do not follow. |
| M12 | An instance switch for operators? | None. Memory is available where chat is. A config switch is a schema change nobody has asked for, and the operator stores nothing either way. |
| M13 | What does the person control? | A new page, Settings ▸ Memory. Switch memory off. Switch off making new ones while still using what is kept. Read, edit and delete each memory. Write one. Delete all of them. Switching off deletes nothing. |
| M14 | Encryption and the salt | Don't copy the claim. Memories sit in IndexedDB as plain text, as conversations already do, protected by the browser keeping one site's data from another and by the device's own lock. Encrypting with a key the page itself holds protects against nothing that can read the page. |
| M15 | Sign-out and deleting the account | Follow device chats on each client. On the web, signing out leaves them, and another person signing in on the same browser can't see them, because the key is the person and account. Deleting the account deletes them on that device. On phones they go at sign-out, as `DeviceChats` does. |
| M16 | Moving memories between devices | Export to a file and import from one, on Settings ▸ Memory, in slice 4. No sync. It is the one honest way to carry them while they are kept on the device, and Venice has not shipped it. |
| M17 | Limits | 2,000 memories per person and account on a device, 200 characters each. Past the limit the least important and least recently used go first. A new memory that says nearly the same as an old one replaces it. |
| M18 | Uploaded documents as memory | Not in this plan. It is a different feature with its own limits and a file parser. |
| M19 | The Privacy page | The table gains one row, "What the agent remembers about you". Instance operator and GPU operator both show an eye, with "Sees it while answering. Keeps none of it." under it. Section 9 has the words. |
| M20 | Mock-only mode | Works fully. The mock writes memories from the words of the conversation and makes repeatable vectors from them, so search, the page and the tests run with no engine. |
| M21 | A guest | Has no memory. It needs an account, as Settings does. |
| M22 | Which languages does the model need? | English to start, with the model named in one place so a multilingual one can replace it. The interface is English and an English model is a quarter of the size. Changing it later means each device has its memories embedded again, which the device already does a few at a time. |

## 3. M1 and M2 in full. Where memories live, and what that buys

Keeping memories on the device is what was asked for and what this plan recommends. It should be chosen
knowing what it does and doesn't give today.

**What it gives.** The instance holds no profile of a person. Deleting a conversation doesn't leave a
summary of it behind on a server. And it is the only design that still works on the day a conversation can
be kept on the device alone, which is where `docs/architecture.md` says this is going.

**What it doesn't give yet.** The instance keeps every conversation, so an operator who wanted to know
what a person likes could read it there. Until device-only conversations exist, memory on the device is
tidier, not more private. The Privacy page must not suggest otherwise.

**What it costs.** A memory made in the browser is not on the phone. That is the same gap that led to
decision 208, where keeping conversations on the device alone was dropped because they didn't follow a
person between devices. Here the loss is smaller. A person without their memories still has every
conversation, and the agent is only a little less informed. Export and import (M16) is the bridge.

**The alternative.** Keep memories in the instance's database, one table, searched on the server. It is
about a third of the work. Every client gets it through the API with no store or search of its own, and
memories follow the person. It also puts a written summary of each person's taste and projects on the
operator's server, and it has to be rebuilt when the off switch comes back. If following the person across
devices matters more than where the summary sits, choose this, and sections 4 and 6 move to the server
without changing shape.

The recommendation stands on one thing. The stated direction is that an instance should be able to hold
nothing, and memory built on the server walks away from that.

## 4. What is stored

One IndexedDB database on the web, `livepeer-memory`, with one store, `memories`, indexed by account. It
sits beside `livepeer-chats` and is opened the same way.

| Field | What it is |
| --- | --- |
| `key` | `account:id` |
| `account` | The person and the account they are working in, as device chats use it |
| `id` | Made on the device |
| `text` | The memory, one or two plain sentences, at most 200 characters |
| `tokens` | Its keywords, lower-cased, without common words |
| `vector` | The embedding, one signed byte a number, base64. Absent when none could be made |
| `model` | The embedding model's name and vector length, so a change of model is noticed |
| `importance` | 1 to 10, and 10 matters most |
| `source` | `conversation` or `written` |
| `conversation_id`, `character_slug` | Where it came from, when it came from a conversation |
| `created_at`, `used_at` | When it was made and when it last went to the agent |

A vector made by a different model can't be compared with the current one. Such a memory is found by
keywords until it is embedded again, which the device does a few at a time when the page is idle.

## 5. Making a memory

1. The device counts the agent's finished replies in a conversation. After every third, and only while
   memory and making new ones are both on, it calls `extract_memories` with the last five messages from
   each side, each cut to 600 characters, and the texts of the five kept memories nearest to them.
2. The instance asks the chat model for memories, with instructions that follow M6 and ask for at most
   three, each with an importance. The nearest kept memories are shown so it doesn't repeat them and can
   say when one is out of date. The call is made with the person's builder key. Nothing about it is stored
   and the request body is not logged.
3. The device drops anything under an importance of 4, then calls `embed_texts` for what is left.
4. A new memory whose vector is within 0.9 of an old one replaces it and keeps the older `created_at`.
   Without vectors, the same test is run on keywords.
5. If either call fails, nothing is kept and nothing is shown. The next third reply tries again with a
   window that still covers most of what was missed.

A turn that only made something, with no words from the agent beyond the steps, still counts as a reply.
Extraction never runs on a conversation the device is only reading.

## 6. Finding a memory

When a person sends a message, the device does this before the request leaves.

1. Takes the message's keywords and, at the same moment, asks `embed_texts` for its vector. It waits at
   most 400 ms for that. A late or failed answer means keywords alone for this message.
2. Scores every kept memory two ways. By meaning, the dot product of the two vectors. By keyword, BM25
   over `tokens` with the usual settings (k1 1.2, b 0.75).
3. Merges the two rankings by reciprocal rank with a constant of 60. A message of four words or fewer
   weighs keywords at 0.7 and meaning at 0.3. A longer one reverses that.
4. Keeps a memory only if its meaning score is at least 0.25 or it matched a keyword, so a message about
   nothing in particular brings nothing back by search. Importance breaks ties.
5. Adds the standing memories (section 6a), sends five at most as `memories` and sets their `used_at`.

The instance adds them to the agent's instructions under one heading, telling it that this is what the
person said in earlier conversations, to use it only where it helps, and not to bring it up unprompted. They
are cut to 200 characters each, which keeps the addition near 250 tokens. They are not written into the
conversation's row and are not part of what `get_conversation` returns.

The numbers in this section are starting points. Slice 2 has a test set of memories and messages with the
answers a person would expect, and the numbers move until it passes.

## 6a. Vectors made by the instance

Settled on 6 December 2026 after three other answers were tried and set aside. They are recorded here so
the reasons aren't lost.

| Considered | Why not |
| --- | --- |
| The engine's `embeddings` capability | No operator served it that day. It would also show every message and memory to a second GPU operator, which Venice's design never does. |
| No vectors. Send every memory and let the model choose | Simple, and good at small numbers. But most of a person's profile would pass through the instance and a GPU operator with every message, and it stops working once memories outgrow what a model reads. |
| A model on each device | The text would never leave the device to be embedded. But the instance already sees every message on its way to the chat model, and writes every memory itself, so this protects nothing more. It costs a download on every device and three implementations that must agree. |

**What is built.** The instance loads a small sentence model the first time it is asked for a vector and
keeps it in memory. `embedTexts` runs it. No GPU is needed. Nothing is stored, and request bodies are not
logged.

**Why this is Venice's position.** The party that makes the vector is the party that already handles the
conversation. Nobody new sees anything. The claim stays what it already is. The instance sees a message in
passing and keeps none of it.

**The model is part of the instance.** Its file is fetched when the image is built, by name and checksum
recorded in one place, as the engine's version is. A running instance never fetches it from a model hub, so
a self-hosted one starts with no third party involved. Without the file `embed_texts` answers `model: null`
and devices search by keyword.

**It is the operator's CPU, so it is limited.** Every other costly call spends the person's credits. This
one doesn't, so each person is held to a number of texts a minute, and an API key is held to the same.

**Standing memories.** A request such as "another one like last time" is close in meaning to nothing, so
search alone brings nothing back at the moment a person leans on memory most. The two most important
memories of importance 7 or more therefore go with every message, and search fills the rest of the five.

**One loss against a model on the device.** A memory a person writes by hand is sent to be embedded
straight away, before it has been used in any message.

**Mock-only mode** keeps its own vectors, hashed from the words, so a mock instance needs no model file.

**What was measured** on 6 December 2026, with twelve messages that share no keyword with the memory they
should find, and a set of unrelated ones.

| | all-MiniLM-L6-v2, 8-bit | bge-small-en-v1.5, 8-bit |
| --- | --- | --- |
| Right memory first | 11 of 12 | 11 of 12 |
| File | 23 MB | 34 MB |
| Dimensions | 384 | 384 |

The two found the same memories, so the smaller one is used. Its licence is Apache 2.0. With it an unrelated
message scores 0.19 at most against any memory and a related one mostly 0.33 or more, which is where the
floor of 0.25 comes from. Two texts that say the same thing score 0.98 and two that are alike but different
0.69, so the 0.9 that decides a memory replaces another holds. "Another one like last time" scores 0.18
against everything, which is the case standing memories are for.

**How it runs.** As WebAssembly (`onnxruntime-web`) in a worker thread of the web app's process, so the
thread that answers requests is never held up by it. Fifty texts sent at once took 0.8 seconds in the image
and the main thread's longest stall in that time was 5 ms. The model's own tokenizer is written out in
`apps/web/lib/embeddings/tokenizer.ts`. The native runtime was tried first and
does not load on the image's Alpine Linux. A vector takes 10 to 18 ms and the model loads in under half a
second, the first time a vector is asked for. The vectors match the reference runtime's.

**What it costs an operator.** About 260 MB of memory in the app's process once the model has loaded, and
about 40 MB in the image. An instance where nobody uses memory never loads it. The memory is the runtime's
own and no setting brought it down. This is the number to weigh against a host's smallest size.

**English first.** The model is trained on English. Another language still gets keyword search and standing
memories. A multilingual model is a change to one file (`apps/web/lib/embeddings/model.ts`), and vectors
are kept with their model's name so a device makes them again when it changes.

## 7. The API client and the public API

Three changes, each with a live and a mock implementation and a row in `docs/data-sources.md`.

| Function | Operation | Live | Mock |
| --- | --- | --- | --- |
| `extractMemories` | `extract_memories`, `POST /memories/extract`, output `["MemoryDraft"]` | The engine's `chat` capability, with the model the agent would choose | Rules over the words. A stated like or dislike, a named project, a name to go by |
| `embedTexts` | `embed_texts`, `POST /embeddings`, up to 16 texts, output `Embeddings` (`model`, `dimensions`, `vectors` as base64 signed bytes) | The engine's `embeddings` capability. The instance scales each vector to unit length and to signed bytes before answering | Repeatable vectors hashed from the words, so alike texts land near each other |
| `createConversation`, `sendMessage` | The `memories` field on `create_conversation` and `send_message` | Reaches the agent's instructions | Taken and ignored. The mock agent has no model to tell |

`ChatAvailability` gains `memory`, saying whether memories can be written and whether embeddings are on
offer, so a client knows to run on keywords without finding out by failing.

`Preferences` gains `memory` and `makeMemories`, both on by default, changed through `update_preferences`.

Reading, editing, deleting, writing, exporting and importing memories happen on the device and have no API
function, as the theme and device chats don't. `docs/ui-actions.md` lists them that way.

All of it is in `/api/v1`, so a phone, an API key and MCP can use the two new operations. A script that
sends `memories` of its own is doing nothing the `text` field doesn't already allow.

## 8. Where the code goes

- `packages/user-app/src/memory/`. The store, the keyword scoring, the vector scoring, the merge, the
  replace-or-add rule and the limit. Everything but the store is a plain function with tests.
- `packages/api-client/src/memory.ts` and `mock/memory.ts`. The two functions, the limits both clients
  share, and the instructions for extraction.
- `packages/api-client/src/agent/route.ts`. `routingMessages` takes the memories and adds the heading.
- `packages/user-app/src/settings/memory.tsx`. The page.
- `apps/web/lib/public-api/operations.ts`. The two operations and the new field.

No migration. The instance's database is untouched apart from the two preference keys, which need none.

## 9. Screens and states

**Settings ▸ Memory.** A new tab after Privacy.

- Two switches at the top. "Remember across conversations" and, under it, "Add new memories as we talk".
- One line under them. "Memories are kept in this browser. They aren't on your other devices."
- The list, newest first, each row the memory's text and a quiet line with when it was made and the
  conversation it came from. A row opens in place to edit or delete. "Add a memory" above the list.
- "Export", "Import" and "Delete all" at the foot. Delete all asks first.
- Loading shows the rows' shapes. Empty says "Nothing remembered yet. As you talk with the agent, it will
  note what you like and what you're working on." An error reading the store says the browser wouldn't
  open it, with a way to try again. Where chat isn't available the page says memory needs it.

**In a conversation.** The first time a memory is made on a device, one line under the agent's reply says
"Remembered for next time" with the memory's text and a link to the page. After that it is silent. A reply
that used memories has a small mark that opens to the ones it was given.

**Privacy.** The new row, opened, reads along these lines. "The agent keeps short notes on what you like
and what you're working on. They are stored in this browser. The few that fit your message are sent with it
so the agent can use them. The instance and the GPU operator see those while they answer and keep none of
them. Your conversations are a separate row, and the instance keeps those."

Each of these is a decision for the design log once built, in dark and light and at mobile width.

## 10. Tests

- The store against a fake IndexedDB. Add, replace, limit, per-account separation, a database that exists
  without its table.
- Keyword scoring, vector scoring and the merge, as plain functions, and the recall test set from section 6.
- Scaling to signed bytes and back, and that a vector from another model is never compared.
- `extract_memories` and `embed_texts` through the public API in mock-only mode, with their limits and
  refusals.
- `routingMessages` with memories. They appear once, under their heading, cut to length, and the whole
  still fits the context.
- That the conversation store never receives a memory.
- The main flow in the browser. Three replies, a memory appears on the page, a new conversation uses it.

Nothing in these spends. Section 11 says where a paid call first happens.

## 11. Slices

| # | Slice | What exists at the end |
| --- | --- | --- |
| 1 | The API client and the two operations, on mocks | `extractMemories`, `embedTexts`, the `memories` field and the two preferences, with tests and docs. A read-only look at the engine's offerings for `embeddings`, and the cost worked out from the price list. |
| 2 | The store and the search on the web | Memories are made and found in mock-only mode. No page yet. The recall test set passes. |
| 2a | Vectors made by the instance | The model measured and chosen, run inside the web app, `embedTexts` switched from the engine to it with a limit on each person, standing memories sent with every message, the person's own name kept out of memories, and the recall set passing with real vectors. |
| 3 | Settings ▸ Memory, the lines in a conversation and the Privacy row | The whole feature on the web, in mock-only mode. Screenshots in dark, light and mobile width. |
| 4 | Live, then export and import | One paid test of `extract_memories`, asked for first. Export and import. |
| 5 | iOS | A store beside `DeviceChats`, the search in Swift, Settings ▸ Memory. Vectors come from `embed_texts`. |
| 6 | Android | The same from the same spec, with iOS as the behavioural reference. |

A commit and a pull request after each.

## 12. What this plan does not do

- Stop an instance keeping conversations. The owner set the direction on 6 December 2026. Conversations
  will eventually be kept in the browser alone by default, and an operator will be able to choose between
  that and keeping them on the instance. It is a setting, not a fixed behaviour. `privacy.retainChats` is
  still in the config schema and unread since decision 209, so the setting comes back under that name, with
  its switch in the console and `get_privacy` telling every client which way it is set. That is the next plan. It needs a conversation the server holds
  only while a turn runs, with no hour afterwards, and somewhere for a video that finishes later to land.
  It also has to answer decision 208, since a conversation kept on one device doesn't follow a person to
  another. This plan is built so that memory needs no change when it arrives.
- Sync memories between devices.
- Turn uploaded documents into memory.
- Give each character a memory of their own.
- Search a person's old conversations. Memory is the short notes, not the transcripts.
- Encrypt what is in the browser.

## 13. For the conversations plan

When an operator chooses to keep conversations on the instance, people will expect memory to follow them
between devices as conversations do, and memory kept on a device won't. The device's store is behind an
interface (`DeviceMemories`), so a store on the instance can be added for that mode. Whether to is decided
with the conversations switch, not here.

## Built so far

### Slice 1, the API client and the operations (6 December 2026, branch `claude/memoria-like-architecture-90f665`)

- `packages/api-client/src/memory.ts` holds what the instance and a device agree on. The limits, the
  instructions for writing memories, reading the model's answer, the guard on what must never be written,
  keywords, and packing a vector to signed bytes and back.
- `extractMemories` and `embedTexts` are in the API client with a live and a mock implementation each
  (`live/engine.ts`, `mock/memory.ts`) and rows in `docs/data-sources.md`.
- `extract_memories` (`POST /memories/extract`) and `embed_texts` (`POST /embeddings`) are in `/api/v1`.
  `create_conversation` and `send_message` take `memories`. `get_chat_availability` answers with `memory`.
  `Preferences` has `memory` and `makeMemories`, both on by default.
- The agent is told the memories under their own heading (`routingMessages`). They are removed before a
  message reaches the conversation store, and a test checks the stored record and `get_conversation` for them.
- Both phone clients were regenerated and the two fixtures they decode were updated. No phone uses memory yet.

Read from the engine, without spending.

- `GET /v1/offerings` listed 22 offerings and no embeddings app. That is why the instance makes
  the vectors itself (slice 2a).
- One language app was on offer, `blueclaw/chat/qwen4-35b-a3b`, at 1 wei a token, with no price in dollars
  given. At that rate an extraction, about 2,000 tokens in and out, costs nothing a person would notice. M10
  stands, and the real figure is read from the job's cost at the first paid test in slice 4.

Not verified.

- Neither new function had been run against the live engine at this point. Slice 4's paid test did it, below.
- The live shape of an embeddings answer is the capability registry's and has not been seen from a runner.
- How well the chat model follows the extraction instructions was unknown until it was asked. The paid test
  below asked it.

### Slice 2, the store and the search on the web (6 December 2026, same branch)

- `packages/user-app/src/memory/` holds the device's side. The record (`kept-memory.ts`), the IndexedDB store
  `livepeer-memory` with how far each conversation has been read (`device-memories.ts`), the search
  (`find-memories.ts`), the replace-or-add rule and the limit (`keep-memories.ts`), and `recall` and
  `rememberFrom`, which tie them to a conversation (`device-memory.ts`).
- The chat screen writes memories as the third, sixth and ninth reply land, and never from a conversation
  only opened to read. The chat screen and Home send what fits with each message. Both follow the person's
  `memory` and `makeMemories` preferences, read on the server (`personalMemory`).
- Two server actions, `extractMemoriesAction` and `embedTextsAction`, call the two API client functions.
- There is no page yet, so nothing in the interface says a memory was made. That is slice 3.

Three things differ from sections 5 and 6, each found while building.

- **Keywords lose their plural and their request words.** "shots" finds "shot", and words such as make,
  another, like and please are not keywords. Without this a keyword search missed most of what it should find.
- **Up to two of the most important memories are added.** A vague request such as "another one like last
  time" shares no word with what it needs. Only memories of importance 7 or more are added, after whatever
  the search found. Slice 2a made this the rule with or without vectors (section 6a).
- **A message asks for its vector only when a kept memory has one.** With nothing to compare it to, the call
  is not made.

Checked.

- 16 tests in `packages/user-app/src/memory/memory.test.ts`, against a fake IndexedDB and the API client in
  mock-only mode. They include the recall set, eight memories and seven messages, each of which brings back
  the memory a person would expect first, with vectors and with keywords alone.
- Run in a browser against a mock-only instance. After the third reply two memories were in IndexedDB with
  their vectors. A new conversation from Home then sent both with its first message.

Not verified.

- Nothing has run against the live engine.

### Slice 2a, vectors made by the instance (6 December 2026, same branch)

- `apps/web/lib/embeddings/` holds the model's name, source and checksums (`model.ts`), its tokenizer
  (`tokenizer.ts`), the thread the model runs in (`worker.mjs`) and the embedder with its limit (`index.ts`).
  The thread's file is started by its path and is not bundled, so `next.config.ts` names it and the runtime
  it imports for the standalone output. A thread that stops is started again at the next request. `apps/web/lib/api.ts` hands the embedder to
  the API client as an option, so the client still knows nothing about a model file.
- `pnpm embeddings:fetch` fetches the two files and checks them. The Dockerfile runs it at build and the
  image carries the model in `apps/web/models`. CI fetches it too, cached, so the tests run on the real model.
  `EMBEDDING_MODEL_DIR` names another folder for an instance run outside the image.
- `embedTexts` no longer goes to the engine. The engine path and the question to its maintainer (Q46) are
  withdrawn.
- Each person is held to 120 texts a minute. Past that `embed_texts` answers 429 `rate_limited`, and the web
  falls back to keywords for that message.
- The floor for a match by meaning is 0.25, set against the real model. Standing memories are permanent.
- The person's own name is never written. The instructions say so and the guard catches "goes by" and
  "is called".

Checked.

- The tokenizer gives the reference tokenizer's ids for six texts, accents, punctuation and unknown words
  among them, and the vectors match the reference runtime's to three places.
- With the real model, four messages each find a memory they share no keyword with, and four unrelated
  messages stay under the floor.
- The Docker image was built and the thread started inside it as the app's user, from the file and runtime
  the image carries. It gave the reference vector.

Not verified.

- The embedder has not been called through a signed-in request on a production build. A mock-only
  instance uses the mock's vectors, and signing in to a real one needs an engine. The pieces either side
  are tested, the real request is not.
- The limit is counted in the process. Two app processes would each allow 120. One process is what the
  image runs today.
- Nothing has run against the live engine.

### Slice 3, Settings ▸ Memory, the lines in a conversation and the Privacy row (6 December 2026, same branch)

- `packages/user-app/src/settings/memory.tsx` is the page, at `/studio/settings/memory`. The tab is there only where
  the instance has the app. Adding, changing and deleting are plain functions in
  `packages/user-app/src/memory/write-memory.ts`.
- A reply shows "Used 2 memories" when it was given any, and the first memories a browser makes are announced
  once under their reply as "Remembered for next time" (`chat/agent-turn.tsx`).
- The browser's store has a third table, `sent`, with the memories that went with each reply. Delete all
  clears it with the rest.
- Privacy has the row "What the agent remembers", and `get_privacy` has the matching sentence.
- Design decisions 210 to 216 in `docs/design-proposals.md`. Screenshots in dark, light and at mobile width
  are in `docs/screenshots/`, named `settings-memory-*`, `chat-remembered-*`, `chat-used-memories-*` and
  `settings-privacy-memory-*`.

Three things differ from section 9.

- **Export and Import came in slice 4,** below.
- **A memory a person writes or corrects is kept at importance 8,** so it goes with every message.
- **"The first time" is whenever a browser has no other memories,** so it is said again after Delete all.
  No separate flag is kept.

Checked.

- 75 tests in `packages/user-app`, with new ones for writing, rewriting and deleting a memory, the first-time
  rule, the record of what was sent, the tabs and the Privacy row.
- The whole flow was run in a browser on a mock-only instance, in dark and light and at 390 wide. Three
  messages made two memories and the line appeared. A new conversation from Home sent both and showed them
  under its reply. A memory was added by hand, one was opened to edit, and Delete all asked first.

Not verified.

- The page's unreadable-storage state and the note for an agent with no language model were not seen in a
  browser. Both are plain branches with no test of their own.
- Nothing has run against the live engine.

### Slice 4, export and import (6 December 2026, same branch)

- `packages/user-app/src/memory/carry-memories.ts` makes the file and reads one. The file is JSON with a
  version, when it was made, and for each memory its sentence, importance, source, date, conversation and
  character. It holds no vectors, since those belong to a model, and the browser that opens it makes its own.
- Import leaves a memory already here in the same words alone, and one that says nearly the same as a kept
  memory replaces it. Vectors are asked for sixteen at a time until the instance declines, which is what the
  limit of 120 a minute does to a large file. The rest are found by their words, and get their vectors the
  next time memories are written.
- A file edited by hand still opens. An entry with no words is passed over, and anything else missing gets a
  plain default. A file that isn't an export, or is from a newer version, is refused and nothing changes.
- Design decision 217. Screenshots `settings-memory-imported-*`.

Checked.

- 79 tests in `packages/user-app`, four of them new, for a round trip between two accounts, a hand-edited
  file, the refusals, and an instance that declines part way.
- In a browser on a mock-only instance. One browser wrote three memories and exported them. Four others, in
  dark and light and at 390 wide, imported the file and showed the three. The same file again said everything
  was already here, and a file of plain text was refused in its own words.

### The paid test on the live instance

Run on 6 December 2026, after the merge of pull request 149, in Chrome on the Railway instance, signed in as
the owner, with both switches on.

- Three messages were sent in a new conversation, each asking for words and nothing made. They named a film in
  progress and its character, a taste for handheld shots in natural light, the 9:16 shape, clips of about
  eight seconds, and a dislike of saturated colour.
- After the third reply the conversation showed "Remembered for next time" with two memories. "Working on a
  short film called "Low Tide" about a lighthouse keeper named Maren." came back at importance 10, and
  "Prefers 9:16 aspect ratio, clips around 8 seconds, handheld shots, natural light, and desaturated colors."
  at importance 8. The model, `gemma4-26b`, followed the note format, so the parser has now read a real answer.
  Nothing private was written. The second note folds four tastes into one sentence, which is within the rules
  and means one memory carries them all or none.
- Both were in the browser's store with a 384-byte vector under the model name `all-MiniLM-L6-v2-q8`. The
  instance's own embedder works on the production build, in its worker thread.
- Settings ▸ Memory listed both, each marked as from a conversation.
- The cost console counted four chat jobs for the day, the three replies and the extraction, at 0.00048 US
  dollars wholesale together. An extraction costs a few hundredths of a cent. M10 stands.

- A fourth message, in a new conversation, asked for a lighthouse at dusk "the way I'd want it for my film"
  and named none of the tastes. The reply described a handheld shot in desaturated tones and natural light,
  and the conversation showed "Used 2 memories". The browser recorded both as sent with that message and
  stamped both as used.

Not checked in this test.

- The search choosing between memories. Both memories score 7 or more, so both go with every message whatever
  the search finds. A browser with more memories than a message carries is still only tried on a mock instance.
- The extraction's own share of the cost. The console gives the jobs together.

Seen in passing.

- Settings ▸ Usage said "No usage yet" after the four jobs, while the balance showed 1.76 dollars of the
  allowance spent. Chat jobs do not appear there. That is older than memory and is not looked into here.
- The browser logged one React hydration error (418) on a page load during the test. Which page and whether
  this change caused it is not known.

## Sources

- Venice, "Venice Memoria technical overview", 23 January 2026, read on 6 December 2026.
  https://venice.ai/blog/venice-memoria-technical-overview
