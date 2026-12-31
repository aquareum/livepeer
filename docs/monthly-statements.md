# Monthly statements

Statements, under Money in the console, has a line for every month: what was added, what was spent and what was left.
A month opens to the same figures with each time money was added, and what was spent by model and by person or key.
Once it has ended it can be downloaded as a PDF or a spreadsheet, for an owner to keep or send to an accountant.

## Where the figures come from

| Figure | From |
|---|---|
| Spent | The engine's own record of costs, `GET /v1/costs/summary`, from the beginning until a moment. A month is the difference between two of those |
| Added | The instance's own record (below) |
| At the start, left | What had been added by then, less what had been spent |

Every amount is in whole cents and is the difference between two totals that were each rounded once. So a month always
adds up, and it starts with exactly what the one before ended with. Lines by model and by person are rounded so that
they add up to the month's total too.

Months are in UTC, so that a statement is the same whoever opens it. Costs goes by the reader's own clock, so a job
from the first or last hours of a month can be in different months there.

A month can be downloaded an hour after it ends, because the last costs come in a little late. A job still running
then is counted in no month until its cost is known, and the statement says how much that is.

## The record of money added

No payment provider says when money came in: a grant has only its total. So the instance writes that total down whenever
it has changed, in `funding_readings`. It looks every five minutes with the alerts round, when a statement is opened,
and as it raises a limit itself for ETH that arrived, when it also knows how much ETH it was.

- **It starts when an instance first runs a version with it.** A month that began before then shows spending only, and says
  so. A new instance has it from the first day.
- **ETH is counted at what it was worth when it arrived.** Funding shows what the wallet is worth today, so what was
  left can differ from it. The statement says so.
- **Where the alerts round doesn't run**, money added is dated by when someone next looked.
- **A total that goes down** is not money added, and isn't taken off.

It is a note of the provider's totals, never a balance: nothing is allowed or refused by it.

## What it leaves out

- **What customers paid.** Revenue in the console is an estimate. Stripe has the real figures.
- **Tax.** It is a record of what was spent, not a tax invoice or a receipt, and the PDF says so.
- **Network fees and the reserve** of a wallet that pays for jobs, which are not spent on jobs.

## Where it is

| What | Where |
|---|---|
| The sums | `packages/api-client/src/operator/statements.ts` |
| Reading them | `apps/web/lib/operator/statements.ts` |
| The record | `apps/web/lib/operator/funding-readings.ts` |
| The PDF and the spreadsheet | `apps/web/lib/operator/statement-{pdf,sheet}.ts` |
| The page | `packages/console/src/views/statements.tsx` |
| For agents and scripts | `operator_list_statements`, `operator_get_statement`. Not open to the team's own agents, since they name people |

The PDF is set in Inter, which has Latin, Greek, Cyrillic and Vietnamese letters. A letter it doesn't have, such as a
Chinese one, is a question mark in the PDF. The page and the spreadsheet have every letter.
