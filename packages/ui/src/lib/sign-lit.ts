/** Kept for the visit once the badge beside the wordmark has been switched on. Studio and the console share it. */
export const SIGN_LIT = "sign-lit";

/** The badge has flickered on. From here it is simply lit: on other pages, in the other product, and when the sidebar is opened again. */
export function keepSignLit(): void {
  document.documentElement.dataset.signLit = "";
  try {
    sessionStorage.setItem(SIGN_LIT, "1");
  } catch {
    // Storage unavailable: it flickers again on the next page load.
  }
}
