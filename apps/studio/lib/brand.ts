import type { InstanceDescription } from "@livepeer/api-client/types";
import type { Brand } from "@livepeer/ui";

/** Studio's own name and marks, for one that opens any gateway. Beside an instance it has that instance's. */
export const STUDIO_BRAND: Brand = { name: "Livepeer", symbol: "/studio/brand/livepeer-symbol.svg", wordmark: "/studio/brand/livepeer-wordmark.svg", tint: true };

/** Nothing of an owner's behind Home, so the floor of an empty set shows. */
export const STUDIO_STAGE = { video: null, image: null, poster: null, aurora: false };
/** The sky every instance came with before the floor. Nobody chose it, so it isn't an owner's own background. */
const SHIPPED_SKY = "/home/aurora.webp";

/** What an instance puts behind Home. */
export function backdropOf(home: InstanceDescription["home"]) {
  if (!home.background_video && home.aurora && home.background_image?.endsWith(SHIPPED_SKY)) return STUDIO_STAGE;
  return { video: home.background_video, poster: home.background_poster, image: home.background_image, aurora: home.aurora };
}
