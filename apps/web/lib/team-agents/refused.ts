/** What an agent posted that isn't taken, in words for the agent, with the code its answer ends with. */
export class FindingRefused extends Error {
  readonly code: "invalid_finding" | "already_reported" | "finding_limit" | "invalid_proposal" | "nothing_to_change" | "declined_before" | "change_not_allowed";
  constructor(message: string, code: FindingRefused["code"]) {
    super(message);
    this.name = "FindingRefused";
    this.code = code;
  }
}
