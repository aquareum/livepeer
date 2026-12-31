const SIZE = 22;

/** The Library in the navigation that is on screen: the sidebar's or the phone's. */
const libraryMark = (): HTMLElement | null => [...document.querySelectorAll<HTMLElement>('[data-nav="/studio/library"]')].find((link) => link.getClientRects().length > 0) ?? null;

/** Shows where something was put: a small copy of it goes to Library in the navigation. */
export function carryToLibrary(made: HTMLElement): void {
  const mark = libraryMark();
  const from = made.getBoundingClientRect();
  if (!mark || from.width === 0) return;
  const picture = made.querySelector<HTMLVideoElement | HTMLImageElement>("video, img");
  const width = 160;
  const height = (width * from.height) / from.width;
  let copy: HTMLElement;
  if (picture) {
    const canvas = document.createElement("canvas");
    canvas.width = width * 2;
    canvas.height = height * 2;
    canvas.getContext("2d")?.drawImage(picture, 0, 0, canvas.width, canvas.height);
    copy = canvas;
  } else copy = made.cloneNode(true) as HTMLElement;
  copy.setAttribute("aria-hidden", "true");
  Object.assign(copy.style, { position: "fixed", left: "0", top: "0", inset: "0 auto auto 0", width: `${width}px`, height: `${height}px`, zIndex: "45", overflow: "hidden", pointerEvents: "none", transformOrigin: "0 0" });
  document.body.append(copy);
  const icon = (mark.querySelector("svg") ?? mark).getBoundingClientRect();
  const large = from.width / width;
  const small = SIZE / Math.max(width, height);
  const x = icon.left + (icon.width - width * small) / 2;
  const y = icon.top + (icon.height - height * small) / 2;
  const at = (left: number, top: number, scale: number) => `translate(${left}px, ${top}px) scale(${scale})`;
  copy.animate(
    [
      { transform: at(from.left, from.top, large), opacity: 0, borderRadius: `${16 / large}px` },
      { transform: at(from.left + from.width * 0.1, from.top + from.height * 0.08, large * 0.8), opacity: 1, borderRadius: `${16 / large}px`, offset: 0.22, easing: "cubic-bezier(.4,0,.3,1)" },
      { transform: at(x, y, small), opacity: 1, borderRadius: "40px", offset: 0.92 },
      { transform: at(x, y, small * 0.6), opacity: 0, borderRadius: "40px" },
    ],
    { duration: 820, fill: "forwards" },
  ).onfinish = () => {
    copy.remove();
    mark.querySelector("svg")?.animate([{ transform: "none" }, { transform: "translateY(-3px) scale(1.22)", offset: 0.35 }, { transform: "none" }], { duration: 520, easing: "ease-out" });
  };
}
