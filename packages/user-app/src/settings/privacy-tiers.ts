import type { PrivacyDescription, PrivacyTier } from "@livepeer/api-client/types";

/** What one party does with one kind of thing: sees it, holds it for an hour and then forgets it, or never receives it. */
export type PrivacySight = "sees" | "hour" | "hidden";

/** One kind of thing about a person, and what each of the two parties a job passes through does with it. */
export interface PrivacyRow {
  label: string;
  /** A few words on why, or for how long, where the label doesn't say it all. */
  hint: string | null;
  /** The full account, shown when the row is opened. */
  detail: string;
  instance: PrivacySight;
  compute: PrivacySight;
}

/**
 * Who can see a job, written for the person signed in to this instance: a small table of what each party
 * sees here, and nothing about other ways to run the software. `describePrivacy` says the same in sentences
 * for `get_privacy`, and adds those other ways as its later tiers.
 */
export interface PrivacyAccount {
  retains_chats: boolean;
  /** `instance` and `compute` name the two parties, as the table's column heads. */
  here: { lead: string; instance: string; compute: string; rows: PrivacyRow[]; caution: string };
}

const LIBRARY = "Keeps what you make and upload in your library, with the prompts you used, until you delete them.";

/** What the instance does where people use the app, by whether its operator keeps chats. */
const APP_ON_DEVICE = [
  "Knows who you are, because you're signed in.",
  "Reads your prompt to send the job.",
  "Holds a conversation until an hour after your last message. After that it is kept on your device only.",
  LIBRARY,
];
const APP_ON_SERVER = [
  "Knows who you are, because you're signed in.",
  "Reads your prompt to send the job.",
  "Keeps your conversations on its servers, so you can return to them from any device, until you delete them.",
  LIBRARY,
];

/** The same where there is no app and every job arrives through the API or an agent: nothing is kept on a device. */
const API_OUTPUTS = "Keeps what you make and upload, with the prompts you used, until you delete them. You read them back through the API.";
const API_HELD = [
  "Knows who you are, because your API key identifies you.",
  "Reads your request to send the job.",
  "Holds a conversation you start through the API until an hour after its last message, then forgets it.",
  API_OUTPUTS,
];
const API_KEPT = [
  "Knows who you are, because your API key identifies you.",
  "Reads your request to send the job.",
  "Keeps a conversation you start through the API until you delete it.",
  API_OUTPUTS,
];

const COMPUTE = [
  "Sees the content of the one job it runs.",
  "Doesn't see who sent it. Your identity is removed before the job leaves this instance.",
  "Doesn't see anything else you've done.",
];

const CAUTION = "GPU operators are independent and not bound by a no-retention agreement, so treat a job's content as visible to the one that runs it.";

/** The other ways to run the software, for `get_privacy`. A person using this instance can't choose them here. */
const ELSEWHERE: PrivacyTier[] = [
  {
    name: "Your own instance",
    status: null,
    summary: "Run this software yourself and you are its operator.",
    instance_sees: "Only you. Nobody else runs the instance or sees what passes through it.",
    compute_sees: "The same as on this instance. The content of the one job it runs, with no identity attached.",
  },
  {
    name: "Verified compute",
    status: "Planned, not available",
    summary: "Secure hardware that whoever runs the GPU can't see into.",
    instance_sees: "The same as on this instance.",
    compute_sees: "Nothing of the content, because the job would run inside hardware that proves what it is running.",
  },
  {
    name: "Your own compute",
    status: "Advanced",
    summary: "Your own instance on your own GPUs. Nobody else sees anything.",
    instance_sees: "Only you.",
    compute_sees: "Only you, because the GPUs are yours.",
  },
];

const row = (label: string, hint: string | null, detail: string, instance: PrivacySight = "sees", compute: PrivacySight = "hidden"): PrivacyRow => ({ label, hint, detail, instance, compute });

/** The table's rows, by whether there is an app and whether the operator keeps chats. They say what the sentences above say. */
function rows(retainsChats: boolean, app: boolean): PrivacyRow[] {
  const kept = "Kept until you delete them";
  const stripped = "Your identity is removed before a job leaves the instance, so the GPU operator never learns who sent it.";
  const oneJob = "The GPU operator sees the content of the one job it runs, and nothing else you've done.";
  return app
    ? [
        row("Who you are", "You're signed in", `The instance operator knows who you are, because you're signed in. ${stripped}`),
        row("Your prompts and results", null, `The instance operator reads your prompt to send the job. ${oneJob}`, "sees", "sees"),
        retainsChats
          ? row("Your conversations", "Kept on the server until you delete them", "The instance keeps your conversations on its servers, for your convenience, so you can return to them from any device. They stay until you delete them. A GPU operator never receives a conversation, only the job that comes out of it.")
          : row("Your conversations", "Only on your device after an hour", "The instance holds a conversation until an hour after your last message, so the agent can carry on. After that it is kept on your device only. A GPU operator never receives a conversation, only the job that comes out of it.", "hour"),
        row("Your library", "What you make and upload, until you delete it", "The instance keeps what you make and upload, with the prompts you used, until you delete them. A GPU operator has seen the one result it made, and none of the rest."),
      ]
    : [
        row("Who you are", "Your API key identifies you", `The instance operator knows who you are, because your API key identifies you. ${stripped}`),
        row("Your requests and results", null, `The instance operator reads your request to send the job. ${oneJob}`, "sees", "sees"),
        retainsChats
          ? row("Conversations", "Kept on the server until you delete them", "The instance keeps a conversation you start through the API on its servers, so you can carry it on later. It stays until you delete it. A GPU operator never receives a conversation, only the job that comes out of it.")
          : row("Conversations", "Forgotten after an hour", "The instance holds a conversation you start through the API until an hour after its last message, then forgets it. A GPU operator never receives a conversation, only the job that comes out of it.", "hour"),
        row("Outputs and uploads", kept, "The instance keeps what you make and upload, with the prompts you used, until you delete them. You read them back through the API. A GPU operator has seen the one result it made, and none of the rest."),
      ];
}

function points(retainsChats: boolean, app: boolean): string[] {
  return app ? (retainsChats ? APP_ON_SERVER : APP_ON_DEVICE) : retainsChats ? API_KEPT : API_HELD;
}

/**
 * A plain account of who can see a job on this instance. No claims beyond what is true today. `app` is
 * whether the instance has the user app, which decides whether anything is kept on a device.
 */
export function privacyAccount(retainsChats: boolean, app = true): PrivacyAccount {
  return {
    retains_chats: retainsChats,
    here: {
      lead: `Two parties handle a job. First the instance operator, who runs this ${app ? "app" : "service"}, then the GPU operator, who runs the job.`,
      instance: "Instance operator",
      compute: "GPU operator",
      rows: rows(retainsChats, app),
      caution: CAUTION,
    },
  };
}

const sentences = (list: string[]) => list.join(" ");

/** The same account as `get_privacy` sends it: one tier per way of running the software, this instance first. */
export function describePrivacy(retainsChats: boolean, app = true): PrivacyDescription {
  const first: PrivacyTier = {
    name: "On this instance",
    status: null,
    summary: "How every job you send here is handled.",
    instance_sees: sentences(points(retainsChats, app)),
    compute_sees: `${sentences(COMPUTE)} ${CAUTION}`,
  };
  return { retains_chats: retainsChats, tiers: [first, ...ELSEWHERE.map((tier) => ({ ...tier }))] };
}
