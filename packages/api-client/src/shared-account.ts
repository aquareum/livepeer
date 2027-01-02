/**
 * What the account of a shared key is called, where a person's is their id at sign-in. The engine takes any id.
 * Everything that has to tell the two apart asks `isSharedAccount`.
 */
export const SHARED_ACCOUNT_PREFIX = "shared-key-";
export const isSharedAccount = (accountId: string): boolean => accountId.startsWith(SHARED_ACCOUNT_PREFIX);

/**
 * What the account of a workspace someone made is called. Someone's own workspace is their own account, with their id at
 * sign-in. So this tells apart what no single person is behind, and is not for telling whether something is a workspace.
 */
export const isMadeWorkspace = (accountId: string): boolean => accountId.startsWith("wsp_");

/** An app's own id for its customer (`docs/customer-costs.md`). No spaces, so a full name isn't taken for one. */
export const CUSTOMER_ID = /^[\x21-\x7e]{1,128}$/;
