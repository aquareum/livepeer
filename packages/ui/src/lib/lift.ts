"use client";

const FLIGHT_MS = 720;
/** How far it rises above the straight line there. */
const ARC = 22;
/** How far along the way a thing begins to fade, when only a part of it stays. */
const FADES_FROM = 0.72;

const between = (from: number, to: number, at: number) => from + (to - from) * at;
const eased = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

/**
 * Picks something up from where it is, before what it was on goes away. What it returns sets it down on `to`, the same
 * thing where it will live from now on. It follows `to` while that is still moving. For someone who asked for less
 * motion it is simply there.
 *
 * With `part`, only that piece of it is what `to` is: it is what lands there, and the rest fades on the way.
 */
export function lift(element: HTMLElement, part?: Element | null): (to: HTMLElement | null) => void {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return () => {};
  const from = element.getBoundingClientRect();
  const lands = part?.getBoundingClientRect() ?? from;
  const carried = element.cloneNode(true) as HTMLElement;
  carried.setAttribute("aria-hidden", "true");
  carried.inert = true;
  Object.assign(carried.style, { position: "fixed", left: "0", top: "0", width: `${from.width}px`, height: `${from.height}px`, margin: "0", zIndex: "60", pointerEvents: "none", transformOrigin: "0 0", transform: `translate(${from.left}px, ${from.top}px)` });
  document.body.append(carried);
  return (to) => {
    if (!to) return carried.remove();
    to.style.visibility = "hidden";
    const started = performance.now();
    const step = (now: number) => {
      const t = Math.min(1, Math.max(0, (now - started) / FLIGHT_MS));
      if (t === 1 || !to.isConnected) {
        carried.remove();
        to.style.visibility = "";
        to.animate([{ transform: "scale(1.12)" }, { transform: "none" }], { duration: 360, easing: "cubic-bezier(0.19, 1, 0.22, 1)" });
        return;
      }
      const there = to.getBoundingClientRect();
      const at = eased(t);
      const scale = there.width / lands.width;
      const left = there.left - (lands.left - from.left) * scale;
      const top = there.top - (lands.top - from.top) * scale;
      carried.style.transform = `translate(${between(from.left, left, at)}px, ${between(from.top, top, at) - Math.sin(Math.PI * t) * ARC}px) scale(${between(1, scale, at)})`;
      if (part) carried.style.opacity = String(1 - Math.max(0, (t - FADES_FROM) / (1 - FADES_FROM)));
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  };
}
