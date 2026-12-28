import type { SignInMethodName } from "@livepeer/api-client/types";

/** The buttons a sign-in starts from, few enough for one row. The gateway's own page has every way in, and email leads to it. */
export function waysIn(methods: ReadonlyArray<SignInMethodName>): SignInMethodName[] {
  const has = (method: SignInMethodName) => methods.includes(method);
  const typed = has("email") ? "email" : has("passkey") ? "passkey" : null;
  const straight = (["google", "apple", "discord", "coinbase", "wallet"] as const).filter(has).slice(0, typed ? 2 : 3);
  return typed ? [...straight, typed] : straight;
}

export const WAY_NAME: Record<SignInMethodName, string> = { google: "Google", apple: "Apple", discord: "Discord", coinbase: "Coinbase", wallet: "a wallet", email: "email", passkey: "a passkey" };

/** A gateway's price as a sentence: "It’s free to start.", or the words its listing has. */
export const priceSentence = (price: string): string => (/^free to start$/i.test(price) ? "It’s free to start." : /[.!?]$/.test(price) ? price : `${price}.`);
