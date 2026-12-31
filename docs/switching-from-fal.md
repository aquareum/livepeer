# Switching an app from fal

An app that already makes pictures or video through [fal](https://fal.ai) can use an instance instead by changing where
it sends requests and its key. Model names, inputs and results stay fal's. For any other app, OpenAI's format is the
one more tools speak: `docs/openai-format.md`.

It is the queue half of fal's format, at `/api/fal`, over the same operations as `/api/v1`. A job started this way is
like any other: the same key and budget, the same price, limits and content rules, and it shows in the console.

## What to change

Make an API key on the instance's API page. Then:

**JavaScript**, with `@fal-ai/client` 1.10 or later:

```js
fal.config({
  credentials: process.env.LIVEPEER_API_KEY,
  proxyUrl: { url: "https://your-instance.example/api/fal/proxy", when: "always" },
});
```

**Python**, with `fal-client`, in the environment and with no change to the code. The address has no `https://`:

```bash
FAL_KEY=<your key>
FAL_QUEUE_RUN_HOST=your-instance.example/api/fal
```

**Anything else**: put `https://your-instance.example/api/fal` where `https://queue.fal.run` was. The key goes in
`Authorization: Key <your key>`, as before.

Keep the key on a server. Whoever has it can spend its budget.

## Which models

Those of fal's that the network offers, that this app knows how to ask (`SESSION_MODELS` in
`packages/api-client/src/generation/session.ts`), and that the instance has switched on. Asking for another answers 404
with the names there are.

## What is different

| In fal | Here |
| --- | --- |
| `subscribe`, `queue.submit`, `queue.status`, `queue.result`, `queue.cancel` | The same |
| `run`, `stream`, streamed status, realtime | Not taken. Use `subscribe`, which asks again until it is done |
| A webhook named in a request | Refused, and nothing is started. A shared key can be given one address for notices (`docs/api-keys.md`, section 13), in this app's format |
| Uploading a file, or a `data:` address | Refused. Pass an `https` link that anyone can open |
| Length, shape, resolution, frames and number of results | Kept to exactly, or refused with the nearest there is. Never changed quietly, because they decide what is paid for and what comes back |
| Other settings, such as `seed`, `guidance_scale` or a safety switch | Ignored |
| A size left out | 16:9, 5 seconds and the size this instance usually asks the model for (720p, or 1080p for Kling 4.5), which may not be the model's own default on fal |
| The result | The file's address, and a picture's prompt. No width, seed or timings |
| `queue_position` | Always 0: the place in the queue isn't known |
| Cancelling | Works while a job waits. These models are paid for as they start, so on a live instance there is usually nothing left to stop |

## How it is built

`apps/web/lib/public-api/fal.ts` puts a request into `create_generation`'s input and a generation back into fal's
answers. `apps/web/app/api/fal/[...path]/route.ts` runs them through `runOperation`, so every rule and spending limit there
holds here too.

- **It takes an API key and nothing else.** A browser's session is never read, so another site can't use it.
- **The address a library names is read and never called.** The JavaScript library sends where it was going in
  `x-fal-target-url`. Only its path is used, and only when its host is fal's queue.
- **A request that may have started is never answered in a way that invites a second try.** fal's libraries send a
  request again by themselves after a 429, 502, 503 or 504. Those are answered only when nothing started. The rest are
  a 500. A connection that drops can still be sent again, as with fal itself.

**Whose customer it is for.** With a shared key, send your own id for them in the header `x-customer-id`, and what each one
costs is told apart (`docs/customer-costs.md`). It is a header because the body is the model's own input.

## Why fal's format, and why here

Issue 235 asked both.

- **fal's, beside OpenAI's.** OpenAI's is the format most tools have a setting for, and is the one to use first
  (`docs/openai-format.md`). fal's is for an app already built on fal's libraries: most of the video models the network
  offers are fal's already, so even the model names carry over.
- **In this app.** Keys, budgets and the price before it runs are here. A gateway beside it would need its own.

**Checked** on sample data, 27 December 2026, with fal's own libraries: JavaScript 1.11.0 and Python 1.1.1. Sample data
has no files, so the address of a finished one is checked in tests, by the JavaScript library. **Not checked:** a paid
job on a live instance.
