/** Why an address someone typed didn't lead to a gateway. */
export const NOT_FOUND = {
  none: "No gateway answered there. Check the spelling.",
  old: "This gateway needs an update. Ask whoever runs it.",
  here: "That’s on your computer or network, so it opens in its own Studio.",
} as const;
