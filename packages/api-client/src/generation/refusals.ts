/** Why a generation wasn't started, or couldn't be cancelled. `code` is stable; the message is for the person. */
export class GenerationRefused extends Error {
  readonly code: "insufficient_credits" | "account_paused" | "too_many_in_progress" | "busy" | "already_started" | "not_yours";

  constructor(code: GenerationRefused["code"], message: string) {
    super(message);
    this.name = "GenerationRefused";
    this.code = code;
  }
}

/** Something this instance offers that nothing on the network can do right now. */
export class NotAvailable extends Error {
  readonly app: string;

  constructor(app: string, message = `Nothing on the network offers ${app} right now.`) {
    super(message);
    this.name = "NotAvailable";
    this.app = app;
  }
}

/** How many generations one account may have waiting or being made at once (docs/generation.md, G9). */
export const OPEN_GENERATIONS_LIMIT = 4;
