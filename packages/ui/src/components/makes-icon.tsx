import { AudioLines, Box, Clapperboard, Image, Type, type LucideIcon } from "lucide-react";

import { cn } from "../lib/cn";

const KINDS: Readonly<Record<"video" | "image" | "audio" | "text" | "other", { icon: LucideIcon; tone: string }>> = {
  video: { icon: Clapperboard, tone: "bg-makes-video/12 text-makes-video" },
  image: { icon: Image, tone: "bg-makes-image/12 text-makes-image" },
  audio: { icon: AudioLines, tone: "bg-makes-audio/12 text-makes-audio" },
  text: { icon: Type, tone: "bg-foreground/[0.06] text-muted-foreground" },
  other: { icon: Box, tone: "bg-foreground/[0.06] text-muted-foreground" },
};

/** What a model or service gives back, beside its name: a shape to scan a list by, and a colour for the three media. */
export function MakesIcon({ makes, className }: { makes: keyof typeof KINDS; className?: string }) {
  const { icon: Icon, tone } = KINDS[makes];
  return <span aria-hidden className={cn("inline-flex size-6 shrink-0 items-center justify-center rounded-[7px]", tone, className)}><Icon className="size-3.5" strokeWidth={2} /></span>;
}
