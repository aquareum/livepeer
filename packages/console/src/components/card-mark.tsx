import { cn } from "@livepeer/ui";

/** A payment card in greys, lit from the top left like the ETH mark. */
export function CardMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 96 96" aria-hidden className={cn("[--od:#ffffffb8] [--o1:#5b5b64] [--o2:#2c2c31] [--o3:#141416] dark:[--od:#1c1c1fb0] dark:[--o1:#f1f1f4] dark:[--o2:#c4c4cb] dark:[--o3:#8d8d96]", className)} style={{ filter: "drop-shadow(0 7px 8px rgb(0 0 0/.35))" }}>
      <defs>
        <linearGradient id="card-mark-cb" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="var(--o1)" /><stop offset=".55" stopColor="var(--o2)" /><stop offset="1" stopColor="var(--o3)" /></linearGradient>
        <linearGradient id="card-mark-cs" x1="0" y1="0" x2="1" y2=".7"><stop offset="0" stopColor="#fff" stopOpacity=".34" /><stop offset=".42" stopColor="#fff" stopOpacity=".05" /><stop offset=".43" stopColor="#fff" stopOpacity="0" /></linearGradient>
        <linearGradient id="card-mark-cc" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f4f0e6" /><stop offset="1" stopColor="#b9b3a4" /></linearGradient>
      </defs>
      <g transform="rotate(-9 48 48)">
        <rect x="14" y="26" width="68" height="44" rx="8" fill="url(#card-mark-cb)" /><rect x="14" y="26" width="68" height="44" rx="8" fill="url(#card-mark-cs)" />
        <rect x="21" y="37" width="11" height="8.5" rx="2.2" fill="url(#card-mark-cc)" />
        <g fill="var(--od)"><circle cx="23" cy="59.5" r="1.5" /><circle cx="27.5" cy="59.5" r="1.5" /><circle cx="32" cy="59.5" r="1.5" /><circle cx="36.5" cy="59.5" r="1.5" /></g>
        <g fill="none" stroke="var(--od)" strokeWidth="1.7" strokeLinecap="round"><path d="M68.5 37.5a5.5 5.5 0 0 1 0 7M71.7 35.3a9.5 9.5 0 0 1 0 11.4" /></g>
      </g>
    </svg>
  );
}
