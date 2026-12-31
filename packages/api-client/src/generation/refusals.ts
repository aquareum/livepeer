/** Why a generation wasn't started, or couldn't be cancelled. `code` is stable; the message is for the person. */
export class GenerationRefused extends Error {
  readonly code: "insufficient_credits" | "account_paused" | "too_many_in_progress" | "busy" | "already_started" | "not_yours" | "operation_ref_conflict";

  constructor(code: GenerationRefused["code"], message: string) {
    super(message);
    this.name = "GenerationRefused";
    this.code = code;
  }
}

/**
 * What may start while an update goes in (`docs/updates.md`). `holding`: what is made in a session waits in line, so that what is
 * being made can finish. `closed`: so does everything else, and what can't wait is refused.
 */
export type NewWork = "open" | "holding" | "closed";

/** Said for the minute before an update restarts everything. It is a `busy`, since trying again shortly is what to do. */
export const updatingNow = (): GenerationRefused => new GenerationRefused("busy", "An update is being installed, so nothing was started or charged. Try again in a few minutes.");

/** Something this instance offers that nothing on the network can do right now. */
export class NotAvailable extends Error {
  readonly app: string;

  constructor(app: string, message = `Nothing on the network offers ${app} right now.`) {
    super(message);
    this.name = "NotAvailable";
    this.app = app;
  }
}

/** What the agent says when nothing on the network can answer. */
export const NO_CHAT = "Chat isn't available right now: no language model is being offered. Nothing was made or charged. Try again later.";

/** Said to someone the instance has given no budget. Whoever runs it reads the same words, so they say what to do. */
export const NO_BUDGET = "This account has no budget yet, so nothing was made or charged. Whoever runs this service gives people one on its Funding page, under Starting budget.";

/** How many generations one account may have waiting or being made at once (docs/generation.md, G9). */
export const OPEN_GENERATIONS_LIMIT = 4;
