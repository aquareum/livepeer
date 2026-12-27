import type { PrivacyDescription, PrivacyTier } from "@livepeer/api-client/types";

/** What one party does with one kind of thing: sees it, or never receives it. */
export type PrivacySight = "sees" | "hidden";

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
  /** `instance` and `compute` name the two parties, as the table's column heads. */
  here: { lead: string; instance: string; compute: string; rows: PrivacyRow[]; caution: string };
}

const REPORTED = "If you report something you made, or an app using your API key does, the people who run it can open that one until they've decided.";
const LIBRARY = `Keeps what you make and upload in your library, with the prompts you used, until you delete them. ${REPORTED}`;

/** What the instance does where people use the app. It keeps conversations: there is no setting that stops it. */
const APP_ON_SERVER = [
  "Knows who you are, because you're signed in.",
  "Reads your prompt to send the job.",
  "Keeps your conversations on its servers, so you can return to them from any device, until you delete them.",
  "Reads the few memories your device sends with a message so the agent can use them, and keeps none of them. The memories themselves stay in the browser or on the phone they were made on.",
  LIBRARY,
];

/** The same where there is no app and every job arrives through the API or an agent: nothing is kept on a device. */
const API_OUTPUTS = "Keeps what you make and upload, with the prompts you used, until you delete them. You read them back through the API.";
const API_KEPT = [
  "Knows who you are, because your API key identifies you.",
  "Reads your request to send the job.",
  "Keeps a conversation you start through the API on its servers until you delete it.",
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

/** The table's rows, by whether there is an app. They say what the sentences above say. */
function rows(app: boolean): PrivacyRow[] {
  const kept = "Kept until you delete them";
  const stripped = "Your identity is removed before a job leaves the instance, so the GPU operator never learns who sent it.";
  const oneJob = "The GPU operator sees the content of the one job it runs, and nothing else you've done.";
  return app
    ? [
        row("Who you are", "You're signed in", `The instance operator knows who you are, because you're signed in. ${stripped}`),
        row("Your prompts and results", null, `The instance operator reads your prompt to send the job. ${oneJob}`, "sees", "sees"),
        row("Your conversations", "Kept on the server until you delete them", "The instance keeps your conversations on its servers, for your convenience, so you can return to them from any device. They stay until you delete them. A GPU operator never receives a conversation, only the job that comes out of it."),
        row(
          "What the agent remembers",
          "Kept in this browser, not on the server",
          "The agent keeps short notes on what you like and what you're working on. They are stored in this browser. The few that fit your message are sent with it so the agent can use them. The instance and the GPU operator see those while they answer and keep none of them. Your conversations are a separate row, and the instance keeps those.",
          "sees",
          "sees",
        ),
        row("Your library", "What you make and upload, until you delete it", "The instance keeps what you make and upload, with the prompts you used, until you delete them. If you report something you made, or an app using your API key does, the people who run the instance can open that one until they've decided. A GPU operator has seen the one result it made, any picture you had it start from or change, and none of the rest."),
      ]
    : [
        row("Who you are", "Your API key identifies you", `The instance operator knows who you are, because your API key identifies you. ${stripped}`),
        row("Your requests and results", null, `The instance operator reads your request to send the job. ${oneJob}`, "sees", "sees"),
        row("Conversations", "Kept on the server until you delete them", "The instance keeps a conversation you start through the API on its servers, so you can carry it on later. It stays until you delete it. A GPU operator never receives a conversation, only the job that comes out of it."),
        row("Outputs and uploads", kept, "The instance keeps what you make and upload, with the prompts you used, until you delete them. You read them back through the API. A GPU operator has seen the one result it made, any picture you had it start from or change, and none of the rest."),
      ];
}

/**
 * A plain account of who can see a job on this instance. No claims beyond what is true today. `app` is
 * whether the instance has the user app, which decides whether it speaks of a library or of the API.
 */
export function privacyAccount(app = true): PrivacyAccount {
  return {
    here: {
      lead: `Whatever you send passes through two operators. The instance operator runs this ${app ? "app" : "service"}. The GPU operator runs the machine that does the work.`,
      instance: "Instance operator",
      compute: "GPU operator",
      rows: rows(app),
      caution: CAUTION,
    },
  };
}

const sentences = (list: string[]) => list.join(" ");

/** The same account as `get_privacy` sends it: one tier per way of running the software, this instance first. */
export function describePrivacy(app = true): PrivacyDescription {
  const first: PrivacyTier = {
    name: "On this instance",
    status: null,
    summary: "How every job you send here is handled.",
    instance_sees: sentences(app ? APP_ON_SERVER : API_KEPT),
    compute_sees: `${sentences(COMPUTE)} ${CAUTION}`,
  };
  // Every instance keeps conversations, so this is always true. Phones read it to word a missing conversation.
  return { retains_chats: true, tiers: [first, ...ELSEWHERE.map((tier) => ({ ...tier }))] };
}
