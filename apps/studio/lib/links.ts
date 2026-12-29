/** What someone pastes into their agent to have it set up a gateway of their own. The one named is only where the guide is read. */
export const setUpLine = (gateway: string): string => `Set up my own Livepeer: ${gateway}/setup.md`;

/** The same, written for a person. */
export const setUpByHand = (gateway: string): string => `${gateway}/setup-by-hand`;
