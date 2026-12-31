/**
 * What the account of a shared key is called, where a person's is their id at sign-in. The engine takes any id.
 * Everything that has to tell the two apart asks `isSharedAccount`.
 */
export const SHARED_ACCOUNT_PREFIX = "shared-key-";
export const isSharedAccount = (accountId: string): boolean => accountId.startsWith(SHARED_ACCOUNT_PREFIX);

/** An app's own id for its customer (`docs/customer-costs.md`). No spaces, so a full name isn't taken for one. */
export const CUSTOMER_ID = /^[\x21-\x7e]{1,128}$/;
