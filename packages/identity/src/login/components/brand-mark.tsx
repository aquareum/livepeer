import { useState, type CSSProperties } from "react";

/**
 * The instance's square mark, as the app's own sign-in page shows it. Tinted, the image only gives the
 * shape and is drawn in the text colour, so a one-colour logo follows the theme. The image is asked for
 * with CORS, which a mask needs when the mark is served from the app's address and this page from another.
 * When it can't be loaded, or the instance has none, the first letter of its name stands in.
 */
export function BrandMark({ name, src, tint }: { name: string; src: string; tint: boolean }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span role="img" aria-label={name} className="mx-auto flex size-9 items-center justify-center rounded-field bg-secondary text-lead font-semibold">
        {name.trim().charAt(0).toUpperCase() || "·"}
      </span>
    );
  }
  if (!tint) return <img src={src} alt={name} className="mx-auto h-7 w-auto" onError={() => setFailed(true)} />;
  const mask: CSSProperties = { maskImage: `url("${src}")`, WebkitMaskImage: `url("${src}")`, maskSize: "100% 100%", WebkitMaskSize: "100% 100%", maskRepeat: "no-repeat", WebkitMaskRepeat: "no-repeat" };
  return (
    <span role="img" aria-label={name} className="relative mx-auto flex w-fit">
      <img src={src} alt="" aria-hidden crossOrigin="anonymous" className="invisible h-7 w-auto" onError={() => setFailed(true)} />
      <span aria-hidden className="absolute inset-0 bg-current" style={mask} />
    </span>
  );
}
