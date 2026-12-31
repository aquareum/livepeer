# Using an app made for OpenAI

An app that already makes pictures or video through OpenAI's format can use an instance by changing its address, its
key and the model it names. The code stays as it is.

```bash
OPENAI_BASE_URL=https://your-instance.example/api/v1
OPENAI_API_KEY=<a key from the instance's API page>
```

OpenAI's JavaScript and Python libraries read those two by themselves. In an app with a settings page, they go in "Base
URL" and "API key". Keep the key on a server: whoever has it can spend its budget.

The address is the API's own, so there is one to know. A job started this way is like any other: the same key and
budget, price, limits and content rules, and it shows in the console.

## What is answered

| Request | What it does |
| --- | --- |
| `GET /models`, `GET /models/{id}` | The models, with what each takes and costs. Needs no key |
| `POST /images/generations` | Makes a picture, and answers when it is made |
| `POST /images/edits` | Changes a picture |
| `POST /videos` | Starts a video |
| `GET /videos/{id}`, `GET /videos` | Follows one, or lists them |
| `GET /videos/{id}/content` | Leads to the file |
| `DELETE /videos/{id}` | Deletes one, or cancels one that is waiting |

Requests can be JSON or a form. Chat, speech and transcription aren't here: the separate gateway has them.

## Choosing a model

A model's `id` is its name everywhere else on the instance. Beside OpenAI's own fields, `GET /models` gives:

- `endpoint`: where to send a request for it.
- `architecture`: what goes in and what comes out.
- `supported_seconds`, `supported_sizes`, `supported_resolutions`, `supported_aspect_ratios`.
- `price`: for the length and resolution in `for`, which are what a request gets when it names none. For another, ask
  `GET /generations/quote`.

A request that names no model gets the first one for the work, except that a video gets Grok Imagine Lite where it is on
offer. The best video model is listed first, but costs several times as much and doesn't make every size, so name the
model to get it. Where the network has one model under two names, one from
words and one from a picture, either name does both. The answer's `model` says which ran.

## What is different

| In OpenAI's format | Here |
| --- | --- |
| `seconds`, `size` of a video | Kept to exactly, or refused with what the model has. They decide what is paid for. `duration`, `resolution` and `aspect_ratio` are taken too |
| Left out | 16:9, 5 seconds and the model's usual size: 720p, or 1080p for Kling 4.5, which doesn't make 720p |
| `size` of a picture | Taken as a shape: square, wide (16:9) or tall (9:16). `aspect_ratio` in the answer says which. With none, square |
| `input_reference`, `image` | A file, a `data:` address, an `https` link anyone can open, or a library id. One picture. A file goes in the key owner's library. A shared key has no library, so it sends a link |
| A video that starts from a picture | Has the picture's shape, whatever `size` says |
| `response_format` | With none, a picture is given both as `b64_json` and as `url` |
| `n` above 1, `stream`, `mask`, a clear background | Refused |
| `user` | With a shared key, your id for the customer it is for, so that what each one costs can be told apart (`docs/customer-costs.md`). Passed over when it isn't 1 to 128 characters without spaces, and with a person's own key |
| `quality`, `style`, `output_format` and the like | Taken and not used |
| A setting nobody here knows | Refused by name, since it may be why the request was made |
| `progress` | 0 until it is done, because the network doesn't say |
| `cost`, `url` | Added: what it cost (an estimate until `final`), and the file's address |

## Errors

An error has OpenAI's shape: `message`, `type`, `param` and `code`. The message says what to send instead, and `param`
which setting was at fault.

**Nothing is charged twice.** OpenAI's libraries, and others like them, send a request again by themselves after a 409,
a 429 or a 5xx. Those are answered only when nothing started. When something may have, the answer is a 424, which they
don't repeat, with `x-should-retry: false`. To repeat one safely, send an `Idempotency-Key`: the same key and the same
request start, and charge for, one job. A picture sent as a file is kept anew each time, which makes it another request,
so a repeat of one is refused; name the picture by a link or a library id to repeat it. A connection that drops with no such key can still be sent again, as with any
provider.

## How it is built

`apps/web/lib/public-api/openai.ts` puts requests into this instance's words and back. `openai-route.ts` beside it runs
them through `runOperation`, so every rule and spending limit there holds here too. The routes are in
`apps/web/app/api/v1/{models,images,videos}`.

- **It takes an API key and nothing else**, or nothing for the list of models. A browser's session is never read.
- **What a model can do is read from what it would really be asked** (`sessionSettings` in
  `packages/api-client/src/generation/session.ts`), so the list can't promise what a request then refuses.
- **A model with no price isn't listed**, because it can't be made.

## Why this format

Issue 235 asked which format, and where.

- **It is the one most tools have a setting for.** An app that takes "a provider's URL" nearly always means OpenAI's
  format. OpenAI ended its own video service on 24 September 2026, and its libraries and other gateways still speak it.
- **At the API's own address**, not one of its own. None of its paths was in use here.
- **In this app.** Keys, budgets and the price before it runs are here. A gateway beside it would need its own.

An app built on fal's libraries has a format of its own: `docs/switching-from-fal.md`.

**Checked** on 27 December 2026, on sample data, with OpenAI's own libraries: JavaScript 7.82.1 and Python 3.76.1. Sample
data has no files, so files in and out were checked with the instance's own storage and a stand-in for the model. **On a live
instance**, the same day: one 5-second video at 1280x720 with the Python library, started, followed and downloaded in 33
seconds, for the 15 credits quoted. **Not checked there:** pictures, and starting from a picture.
