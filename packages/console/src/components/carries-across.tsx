/**
 * Lets what two pages share move from one to the other over a whole page load, by its `viewTransitionName`. Both pages
 * have to render this. A browser that can't do it, or someone who asked for less motion, just gets the next page.
 */
export function CarriesAcross() {
  return (
    // Named, so that React puts it in the head: it has to be there before the page is first drawn.
    <style href="carries-across" precedence="default">{`@media (prefers-reduced-motion: no-preference) {
  @view-transition { navigation: auto; }
  ::view-transition-group(*) { animation-duration: 520ms; animation-timing-function: cubic-bezier(0.19, 1, 0.22, 1); }
  ::view-transition-old(*), ::view-transition-new(*) { animation-duration: 240ms; }
  ::view-transition-old(payments-surface) { animation-duration: 120ms; height: auto; }
}`}</style>
  );
}

/** What setting up payments and the Funding page share: the surface, and on it the picture of ETH or the money. */
export const PAYMENTS_SURFACE = { viewTransitionName: "payments-surface" } as const;
export const PAYMENTS_MARK = { viewTransitionName: "payments-mark" } as const;
export const PAYMENTS_AMOUNT = { viewTransitionName: "payments-amount" } as const;
