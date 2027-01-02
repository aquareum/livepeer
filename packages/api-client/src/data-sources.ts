import type { DataSource } from "./types";

/**
 * The single map that decides, per function, whether the live engine or the mock answers.
 * Listed with endpoints and blockers in docs/data-sources.md. MOCK_ONLY=1 forces every entry to "mock".
 */
export const DATA_SOURCES = {
  listOfferings: "live",
  // Live with the agent: the menu lists the language models on the network when the agent runs on one, and
  // the mock agent's models when it doesn't (no builder key, or MOCK_ONLY).
  listAgentModels: "live",
  getCreditBalance: "live",
  listShowcase: "mock",
  listPromptStarters: "mock",
  createGeneration: "live",
  getGeneration: "live",
  listGenerations: "live",
  cancelGeneration: "live",
  quoteGeneration: "live",
  listConversations: "mock",
  getConversation: "mock",
  // Live for the decision and the words: the language model reads the message and chooses to answer, ask,
  // or make a picture or a video. The conversation store, and what gets made, are still mocked.
  createConversation: "live",
  sendMessage: "live",
  deleteConversation: "mock",
  // Kept with the conversation. Making the change itself is the operator client's.
  settleChange: "mock",
  // Memory (docs/memory.md). Written by the language model the agent runs on, and kept only on the device.
  extractMemories: "live",
  // Made by the instance itself, with its own small model (docs/memory.md, section 6a). The engine is never asked.
  embedTexts: "live",
  // Live: one paid job with the person's own key, for any app the instance offers.
  runCapability: "live",
  getRunCost: "live",
  listMedia: "live",
  deleteMedia: "live",
  shareMedia: "mock",
  requestUpload: "live",
  completeUpload: "live",
  getMediaUrl: "live",
  // Kept by the instance in its own database (docs/characters.md). The sample cast in mock-only mode.
  listCharacters: "live",
  getCharacter: "live",
  createCharacter: "live",
  updateCharacter: "live",
  deleteCharacter: "live",
  // Workspaces: mocked until the payment provider has shared accounts (docs/workspaces.md, Q18 to Q24).
  listAccounts: "mock",
  createWorkspace: "mock",
  getWorkspace: "mock",
  renameWorkspace: "mock",
  inviteMember: "mock",
  revokeInvitation: "mock",
  getInvitation: "mock",
  acceptInvitation: "mock",
  declineInvitation: "mock",
  setMemberRole: "mock",
  setMemberLimit: "mock",
  removeMember: "mock",
  leaveWorkspace: "mock",
  transferOwnership: "mock",
  getMemberUsage: "mock",
  // On the network an instance sells credits by card, and nothing else (docs/card-payments.md). The mock's plans and packs
  // are on sample data only.
  getAccount: "live",
  startPurchase: "live",
  getPurchase: "live",
  buyCreditPack: "mock",
  buyCredits: "mock",
  changePlan: "mock",
  getUsage: "live",
  getCustomerCosts: "live",
  forgetCustomer: "live",
  listJobs: "live",
  listApiKeys: "mock",
  getKeyRules: "mock",
  createApiKey: "mock",
  changeApiKey: "mock",
  replaceApiKey: "mock",
  revokeApiKey: "mock",
  verifyApiKey: "mock",
  // Kept by the instance in its own database (docs/preferences.md). The mock's, in memory, in mock-only mode.
  getPreferences: "live",
  deleteAccount: "mock",
  updatePreferences: "live",
  analyseVideo: "mock",
  listLiveLooks: "mock",
  saveLiveLook: "mock",
  listLiveDestinations: "mock",
  addLiveDestination: "mock",
  removeLiveDestination: "mock",
  startLiveSession: "mock",
  updateLiveSession: "mock",
  stopLiveSession: "mock",
  getLiveHealth: "mock",
  startCall: "mock",
  endCall: "mock",
} as const satisfies Record<string, DataSource>;

export type ApiFunctionName = keyof typeof DATA_SOURCES;

export function isMockOnly(env: Record<string, string | undefined> = process.env): boolean {
  const value = env.MOCK_ONLY;
  return value === "1" || value === "true";
}

export function resolveSource(
  name: ApiFunctionName,
  env: Record<string, string | undefined> = process.env,
): DataSource {
  return isMockOnly(env) ? "mock" : DATA_SOURCES[name];
}
