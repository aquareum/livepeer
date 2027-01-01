/** What the desktop app lets its page ask of it (`apps/desktop/src/preload.ts`). Nothing else of the computer is open to the page. */
export interface DesktopBridge {
  /** Calls back once someone has been sent to their browser to sign in. Returns what stops it. */
  onSigningIn(told: () => void): () => void;
  openAgain(): void;
  /** They won't be finishing it. An answer that still comes is turned away. */
  cancel(): void;
}

declare global {
  interface Window {
    livepeerStudio?: DesktopBridge;
  }
}
