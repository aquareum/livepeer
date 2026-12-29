/** A name as the chat writes it, and as a model is given it: short, on one line, and without an address. Emails never leave. */
export const plain = (name: string): string => name.replace(/[\s\u0000-\u001f]+/g, " ").replace(/@\S*/g, "").trim().slice(0, 60) || "someone";
