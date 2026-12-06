import type { PrivacyDescription, PrivacyTier } from "@livepeer/api-client/types";

/** What the instance sees and keeps, by whether its operator keeps chats. */
const KEPT_ON_DEVICE =
  "Processes your prompt to send the job. Your conversations are kept on your device; the instance holds one only until an hour after your last message, so the agent can carry on. What you make, with the words you asked for, and what you upload are kept in your library until you delete them. It knows who you are, because you're signed in.";
const KEPT_ON_SERVER =
  "Processes your prompt to send the job, and keeps your conversations on its servers so you can return to them from any device, until you delete them. What you make, with the words you asked for, and what you upload are kept in your library until you delete them. It knows who you are, because you're signed in.";

const TIERS: PrivacyTier[] = [
  {
    name: "Default, on any instance",
    status: null,
    summary: "How a job is handled unless you choose otherwise.",
    instance_sees: KEPT_ON_DEVICE,
    compute_sees: "Sees the content of the one job it runs. It doesn't see who sent it or anything else you've done; identity is stripped before the job leaves the instance.",
  },
  {
    name: "Self-hosted instance",
    status: null,
    summary: "You run the app yourself, so no outside app provider is involved.",
    instance_sees: "That's you. Nobody else operates the app or can see what passes through it.",
    compute_sees: "Same as the default: the content of the single job it runs, with no identity attached. Jobs still run on the network unless you route them elsewhere.",
  },
  {
    name: "Verified compute",
    status: "Planned, not available",
    summary: "Jobs would go only to compute operators running attested secure hardware.",
    instance_sees: "Same as the default.",
    compute_sees: "Would not be able to see content, because the job runs inside hardware that proves what it's running. This doesn't exist yet.",
  },
  {
    name: "Your own compute",
    status: "Advanced",
    summary: "A self-hosted instance routed only to GPUs you run.",
    instance_sees: "You.",
    compute_sees: "You. Nobody outside your organisation sees anything.",
  },
];

/** The same account where there is no app and every job arrives through the API or an agent: nothing is kept on a device. */
const API_HELD =
  "Processes your request to send the job. A conversation you start through the API is held until an hour after its last message, so it can carry on, then forgotten. What you make, with the words you asked for, and what you upload are kept until you delete them, and you read them back through the API. It knows who you are, because a key is yours.";
const API_KEPT =
  "Processes your request to send the job, and keeps a conversation you start through the API on its servers until you delete it. What you make, with the words you asked for, and what you upload are kept until you delete them, and you read them back through the API. It knows who you are, because a key is yours.";

/**
 * A plain account of who can see a job, per privacy tier, for this instance. No claims beyond what is true
 * today. `app` is whether the instance has the user app, which decides whether anything is kept on a device.
 */
export function describePrivacy(retainsChats: boolean, app = true): PrivacyDescription {
  const kept = app ? (retainsChats ? KEPT_ON_SERVER : KEPT_ON_DEVICE) : retainsChats ? API_KEPT : API_HELD;
  return { retains_chats: retainsChats, tiers: TIERS.map((tier) => (tier.instance_sees === KEPT_ON_DEVICE ? { ...tier, instance_sees: kept } : { ...tier })) };
}
