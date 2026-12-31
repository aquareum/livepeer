# The console's chat

Someone who runs an instance asks how it is doing in plain words, and can make a video in the same place. It is one
conversation in two sizes: the Chat page, and a panel beside a page, opened with Ask.

Built in three parts, all of them built.

1. **Answers and videos** (built).
2. **Changes that wait for a yes** (built, section 6). A set list of actions by role. Someone whose role doesn't allow
   one sends it to the owners' Alerts, as an agent's proposal is (`docs/team-agents.md`, section 10).
3. **Logs, restarts and updates** (built, sections 7 to 9). The first two need a small helper beside each program.

Never: an open command line, or anything that reads or moves the wallet's keys.

## 1. A turn

The person's message goes to the language model that runs Studio's agent, by the same text form
(`packages/api-client/src/agent/desk.ts`): one word on the first line, then its text. The console adds one word, `look`,
with the name of a lookup. The host runs it, gives the model the facts, and asks again, three times at most. Then it
replies in one to three sentences.

The rows under an answer, and the jobs it points at, come from the lookup. The model never supplies a figure for them.
If it reads something and then writes nothing, asks something, or asks for the same again, the lookup's own sentence is
the answer.

The network's models are small and don't always keep to the form. On the first live question (29 December 2026) one asked
"Which person or model?" of a question about every job, then left out `look` and its lookup was shown as the answer. So a
lookup's name alone is read as a lookup, and until something has been read, a question that a lookup covers is looked up
from the person's own words (`lookFromWords`), whatever the model asked or said.

Once a turn has read something, `image` and `video` are no longer offered to it. A name or a label can be anyone's
words, and none of them may start a paid job.

## 2. Who pays

| What | Paid by |
|---|---|
| An answer | An account of the chat's own, "Console chat" in Jobs and Costs. The first question sets aside $5 of Funding for it. It is given $5 more when under $0.25 is left, at most once a day |
| A video or a picture | The person's own budget, as in Studio, after its price is shown and they press Make it |

`apps/web/lib/console-chat/budget.ts` does this. The top-up is named after the day, so asking twice at once adds it once.
Anyone with a role may ask, viewers included: reading is what a viewer is for, and the daily limit is shared by everyone.

## 3. What it may look up

`apps/web/lib/console-chat/lookups.ts`. All hold the reader token, whatever the person's role.

| Lookup | Answers |
|---|---|
| `jobs` | What ran, what failed and why, by day, person or model |
| `spending` | Who and which models cost the most, and what people have left |
| `funding` | What is left to pay for jobs. Never how long it will last |
| `models` | Which are on, how much each is used and fails |
| `operators` | The GPU operators that ran jobs, their speed and failures |
| `health` | Whether the engine is ready, what runs and waits, and its version |
| `logs` | What went wrong on the server itself. Owners only, and never shown to a model (section 7) |

People's names reach whichever GPU operator runs the language model, with what they spent. Email addresses, prompts,
results, keys and GPU operators' own error text don't.

## 4. Where chats are kept

In `conversations`, with `place` saying where one is shown. A chat about the instance stays in the console. One that only
made something is in Studio too, and what it made is in the person's Library either way.

Where Studio is off there is no Library to open, so a video says "Kept in this chat" with a Download button under it.

## 5. How it looks

The opening screen is the last seven days, a square a job, stacked where its time falls and coloured by what it made
(`packages/console/src/chat/skyline.tsx`). Pointing at a question lights the squares it is about: failures in red, the
top spender's jobs, what is running now, videos. An answer about jobs carries the same week with those jobs lit. The
squares fall into place once per visit. A quiet week is drawn with larger squares, and a burst settles onto the
columns beside its hour, within its day, so it doesn't shrink the rest. The canvas is hidden from screen readers,
since the line under the heading and the answer say the same in words. Asked for less motion, all of it is simply
there.

Squares light only while someone points at a question, never by themselves. An hour with no jobs is a thin line on the
ground, so it can't be taken for one.

A line under the squares says that each is a job from the last seven days and names the colours in use. While a question lights some, it says which:
"32 jobs failed this week". Pointing at a square names its model, who asked and when, and pressing it opens that job.

The field says what can be asked about, and keeps still. In a conversation it says "Ask a follow-up". Under an answer, a
job opens when pressed, and the last line leads to all of them on their own page, narrowed the same way. Earlier chats
are behind the clock beside New chat, and deleting one asks first.

## 6. Changes

"Switch off Text to video", "Give Priya $5". The chat answers with a card that says the change, what it means and two
buttons: Not now, and one named for the change. Nothing happens until it is pressed, or the person types yes.

- **What can be asked for** is the list agents on the team propose from (`PROPOSALS`): a model on or off, a model's
  markup, suspending or resuming an account, credit, and cancelling a waiting job. Restarting the engine or discovery is on
  the chat's list alone (section 8). Keys, the team, funding, settings and
  the wallet aren't on it.
- **Where it comes from.** The person's own words, read by us (`changeFromWords`), or the model's `change` where those
  aren't plain enough. The console then finds the model, person or job, checks that the change would change something, and
  writes the card. The model's words are never on it. The kind of work or the network's price
  tells models apart where the name alone doesn't. When it still fits several, each is a line with its price, and pressing
  one asks for the change again by its whole name.
- **Not after reading.** As with a video, `change` isn't offered once a turn has looked something up.
- **Making it** (`makeChatChangeAction`). The browser sends which message, never the change: that is read from the stored
  chat. The person's role has to allow it, and the changes that ask for a recent sign-in ask here too. It is made once, and
  is on Activity under their name.
- **It waits** for a day at most, and only as the newest thing said. After that the chat says to ask again.
- **Where a role doesn't allow it**, the button is "Send to the owners". It goes on Alerts as "Ola wants to switch off Text to
  video", and out by email as "Ola wants to switch off a model". An owner approves or declines it there, and the chat shows the answer. Ten a day each, and the
  same one isn't sent twice while it waits.

`apps/web/lib/console-chat/{changes,offered}.ts`, and `apps/web/lib/team-agents/findings.ts` for what is sent.

## 7. What went wrong on the server

"What went wrong?", "Why are jobs stuck?", "Is the engine down?". An Owner is told what the engine, the console and the list
of GPU operators wrote in the last 24 hours that says something failed: each thing once, how often, and when last. The
lines themselves are behind a press. Anyone else who asks for the log is told that an Owner can look;
what else they ask is answered with what their role may see. "Which jobs are stuck?" lists the jobs, for everyone.

No model is asked, so it costs nothing and works when the engine is down. How the lines are read, and what is
taken out of them, is `docs/server-logs.md`.

## 8. Restarting

"Restart the engine", or the last line of an answer about something still going wrong there. It is a change like any other
(section 6), with a card and a yes, for Owners. The engine's isn't offered while a video is being made: the chat says how
many are, and to try again. Asked to restart the console, payments or the wallet, it says it can't. What happens then is
`docs/server-logs.md`, section 5.

## 9. Updates

"Is there an update?", "Update the engine". The answer says which part has a newer version, with a card that opens GitHub or
gives the command to paste. On a server of one's own with the helper that installs updates, the card has Update, for an Owner.
Everyone who may use the chat gets the same answer. How it can tell, and what an update does, is `docs/updates.md`.

## 10. Not known yet

Changes have been made on sample data only. How often the network's models name one well isn't known; plain requests
don't depend on it.

What an answer costs on the live engine hasn't been measured, and only a few have been asked there. Whether the network's
models can call tools themselves is Q29 in `docs/engine-requests.md`.
