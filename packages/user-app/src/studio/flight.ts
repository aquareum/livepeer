const FLY = { duration: 900, easing: "cubic-bezier(.5,0,.12,1)", fill: "forwards" } as const;
/** How long a page may take to open before the picture gives up waiting for it. */
const WAIT_MS = 6000;

let flying: { copy: HTMLElement; dark: HTMLElement; from: DOMRect; radius: number; end: () => void } | null = null;

/**
 * A portrait leaves its page: the lights go down and it stays where it is, over whatever opens next, until `land` says
 * where it goes. Nothing happens with less motion asked for.
 */
export function lift(picture: HTMLImageElement): void {
  flying?.end();
  const from = picture.getBoundingClientRect();
  if (from.width === 0 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const radius = parseFloat(getComputedStyle(picture.closest<HTMLElement>("[data-portrait]") ?? picture).borderTopLeftRadius) || 0;
  const dark = document.createElement("div");
  const copy = picture.cloneNode() as HTMLImageElement;
  copy.removeAttribute("class");
  copy.alt = "";
  copy.loading = "eager";
  for (const element of [dark, copy]) element.setAttribute("aria-hidden", "true");
  Object.assign(dark.style, { position: "fixed", inset: "0", zIndex: "60", background: "#070708", pointerEvents: "none" });
  Object.assign(copy.style, { position: "fixed", left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, maxWidth: "none", objectFit: "cover", borderRadius: `${radius}px`, zIndex: "61", pointerEvents: "none" });
  document.body.append(dark, copy);
  dark.animate([{ opacity: 0 }, { opacity: 0.82 }], { duration: 420, easing: "ease-out", fill: "forwards" });
  const timer = setTimeout(() => flying?.end(), WAIT_MS);
  flying = {
    copy, dark, from, radius,
    end: () => {
      clearTimeout(timer);
      copy.remove();
      dark.remove();
      flying = null;
    },
  };
}

/** The portrait on its way goes to its place on the page that has opened, and the lights come up. Without one, nothing happens. */
export function land(place: HTMLElement): void {
  const now = flying;
  const to = place.getBoundingClientRect();
  if (!now || to.width === 0) return;
  const { copy, dark, from, radius } = now;
  place.style.opacity = "0";
  dark.animate([{ opacity: getComputedStyle(dark).opacity }, { opacity: 0 }], { ...FLY, easing: "ease-in-out" });
  copy.animate(
    [
      { left: `${from.left}px`, top: `${from.top}px`, width: `${from.width}px`, height: `${from.height}px`, borderRadius: `${radius}px` },
      { left: `${to.left}px`, top: `${to.top}px`, width: `${to.width}px`, height: `${to.height}px`, borderRadius: getComputedStyle(place).borderTopLeftRadius },
    ],
    FLY,
  ).onfinish = () => {
    place.style.opacity = "";
    now.end();
  };
}
