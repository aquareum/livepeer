import { cn } from "@livepeer/ui";

/**
 * The shape ETH is known by, cut like a stone and lit from the top left. Greys only: on a payment screen colour is kept
 * for money arriving. `on="white"` is for a ground that stays white in either theme, such as a QR code's.
 * `inline` is for beside words: no room around it and no shadow.
 */
export function EthMark({ className, on = "surface", inline = false }: { className?: string; on?: "surface" | "white"; inline?: boolean }) {
  const lit = on === "surface";
  return (
    <svg aria-hidden viewBox={inline ? "24 11 48 76" : "0 0 96 96"} className={cn(lit && !inline && "drop-shadow-[0_7px_8px_rgb(20_20_24/0.26)] dark:drop-shadow-[0_7px_8px_rgb(0_0_0/0.55)]", className)}>
      <path d="M48 12 25.5 49.6 48 40z" className={cn("fill-[#8b8b95]", lit && "dark:fill-[#f4f4f7]")} />
      <path d="M48 12v28l22.5 9.6z" className={cn("fill-[#45454d]", lit && "dark:fill-[#9c9ca6]")} />
      <path d="M25.5 49.6 48 63V40z" className={cn("fill-[#55555e]", lit && "dark:fill-[#b9b9c2]")} />
      <path d="M48 63l22.5-13.4L48 40z" className={cn("fill-[#242429]", lit && "dark:fill-[#6d6d77]")} />
      <path d="M25.5 54.5 48 85.5V67.8z" className={cn("fill-[#8b8b95]", lit && "dark:fill-[#f4f4f7]")} />
      <path d="M48 85.5l22.5-31L48 67.8z" className={cn("fill-[#45454d]", lit && "dark:fill-[#9c9ca6]")} />
    </svg>
  );
}
