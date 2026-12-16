import type { PersonApiKey } from "@livepeer/api-client";

/**
 * The API keys made by those who run or use the instance as its own people. Where people sign up as customers
 * (`team` is who runs it), a customer's key is theirs and is on their own page: nobody here builds with it.
 * Anywhere else everyone who signs in is the instance's own (`team` is null).
 */
export const teamKeys = <T extends Pick<PersonApiKey, "user_id">>(keys: ReadonlyArray<T>, team: ReadonlyArray<string> | null): T[] => keys.filter((key) => team === null || team.includes(key.user_id));
