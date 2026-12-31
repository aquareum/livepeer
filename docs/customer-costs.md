# What each of an app's customers costs

Plan and design, 31 December 2026. Built, and not yet run against a live engine. It carries out H23 of `docs/owner-and-merchant.md`: an app that serves many customers
through one shared key says who each request is for, and whoever runs the instance sees what each one cost.

## What a person sees

- **Costs, Customer.** The view that is there today. Each customer an app named is a row, under the app's own id for them,
  with the shared key it came through, its jobs, what was spent and what of that went on failed jobs.
- **No customer named** is a row for each key that names some of its customers and not others, so that a key's rows add up
  to what it spent.
- The Customer view is shown once a shared key exists. Before any customer is named, it says how to name one, with the line
  to add to a request.
- A row opens Jobs, narrowed to that shared key and that customer. The id is in quotes in the search, which finds only what is
  exactly that, so `team-1` doesn't bring `team-10`. An opened job says which customer it was for.
- Where the instance sells, these rows have a cost and no revenue: the app charges its customers, and the instance doesn't.

## What an app sends

| Format | Field |
| --- | --- |
| Ours: `create_generation`, `run_capability` | `customer`, optional, 1 to 128 printable characters without spaces |
| OpenAI's | `user`, which that format has. One that isn't such an id is passed over, since apps written for OpenAI may send anything in it |
| fal's | The header `x-customer-id`, since its body is the model's own input |

- Shared keys only. A person's own key is one person's, and sending `customer` with it is refused and says why. OpenAI's
  `user` is passed over there, as it always was.
- An id and not a name or an email: whoever runs the instance sees it. It is never sent to the engine or a GPU operator.
- It isn't `end_user`, which says who reported a result. A customer can be a company with many users.
- Sending the same `operation_ref` again with another customer is a different request, and is refused as one.
- `get_customer_costs`, for the shared key itself: its own customers' jobs and costs between two times, so a backend can
  put them on its own bills. The console reads the same function across every key.

OpenRouter (`user`) and Vercel's AI Gateway (`user`, reported with `group_by=user`) both work this way: a free-form id on the
request, with nothing to set up first.

## How it is kept

The engine can't record who a job was for (R10) and gives costs by account, or one job at a time (R4). So:

- `customer_jobs` has a row for each job a shared key starts: the job, the key, the customer or null, the model, when it was
  asked for, and its cost once the engine's figure is final. It can't be a column on `generations`: those rows go when a
  result is deleted or a failure is old, and `run_capability` makes none.
- The server's round, once a minute, asks the engine for the final cost of the ended ones, 500 at most and 8 at a time, and
  writes it once. One that isn't final is asked for again after half a minute, then less and less often, to once an hour.
  After 30 days it is left as not final.
- A job that timed out before the engine gave it an id isn't here, so what it cost is under the key and no customer.
- The cost is a copy of the engine's figure, for adding up. It is not a balance, nothing is charged or refused from it, and
  when the engine can answer by customer the table goes.
- Jobs from before this are not in it. Costs says since when customers have been counted.
- Revoking a key keeps its rows. `forget_customer` is for an app whose customer asks to be forgotten: the id is cleared, from
  the key's generations too, and the cost stays under No customer named.

## Not in this

- A limit for each customer. That is the clearinghouse's to hold (H18, Q52).
- Names for customers, and a page for each.
- A customer's own users (`label`, H24).

## Slices

1. The field in the three formats, the table, and the round that fills in costs. Unpaid tests over the fake engine.
2. Costs, Jobs and the empty state, on the rows file the download uses, so the spreadsheet has the same rows. A Customer
   column in the jobs download.
3. `get_customer_costs`, the forget operation and the docs. `corepack pnpm mobile:generate`.

A paid check on the live instance is one job from a shared key with a customer, and is asked for first.
