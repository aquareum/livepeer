"use client";

import { answered, BrandSymbol, Button, DURATION, EASE_OUT_EXPO, cn, type Brand } from "@livepeer/ui";
import { Check, Eye, Lock, Undo2 } from "lucide-react";
import { AnimatePresence, MotionConfig, motion } from "motion/react";
import { useState, type ReactNode } from "react";

/** The marks of whoever makes Studio, which every instance serves. */
const STUDIO: Brand = { name: "Livepeer Studio", symbol: "/brand/livepeer-symbol.svg", tint: true };
const MOVE = { duration: 0.6, ease: EASE_OUT_EXPO } as const;
/** How long the line between the two marks is looked at before the words change. */
const JOINED_MS = 650;

export interface AllowStudioProps {
  /** The instance's own name and marks. */
  brand: Brand;
  studio: { name: string; /** Where it is, as someone reads it. */ host: string; /** Opens it at this instance. */ href: string };
  /** Whether it was let in before this page was opened. */
  allowed: boolean;
  /** Whether whoever is looking may let it in. */
  mayAllow: boolean;
  /** Where Not now goes. */
  home: string;
  allow: () => Promise<{ ok: true } | { ok: false; error: string }>;
}

/** Lets the Studio anyone can use sign this instance's people in. The two marks are joined when it has happened, and not before. */
export function AllowStudio({ brand, studio, allowed: before, mayAllow, home, allow }: AllowStudioProps) {
  const [step, setStep] = useState<"ask" | "allowing" | "joined" | "ready">(before ? "ready" : "ask");
  const [error, setError] = useState<string | null>(null);
  const joined = step === "joined" || step === "ready";

  const press = async () => {
    setStep("allowing");
    setError(null);
    const result = await answered(allow()).catch(() => ({ ok: false as const, error: "That didn’t go through. Try again." }));
    if (!result.ok) {
      setStep("ask");
      return setError(result.error);
    }
    setStep("joined");
    window.setTimeout(() => setStep("ready"), JOINED_MS);
  };

  const words = step === "ready"
    ? { title: `Studio is ready for ${brand.name}`, body: `Everyone on ${brand.name} can use it now.` }
    : mayAllow
      ? { title: `Allow ${studio.name}?`, body: `Everyone on ${brand.name} could sign in from ${studio.host}.` }
      : { title: "Someone who runs it has to do this", body: `Send this page’s link to an owner of ${brand.name}.` };
  const facts = [
    { icon: Eye, text: "Names, emails, prompts and library lists pass through Livepeer’s servers. None of it is kept there." },
    { icon: Lock, text: "It can’t open your console, funding or shared keys." },
    { icon: Undo2, text: "You can remove it any time, under Your apps on the console’s API page." },
  ];

  return (
    <MotionConfig reducedMotion="user">
      <main className="flex min-h-dvh items-center justify-center px-4 py-10">
        <div className="w-full max-w-[440px] rounded-sheet border border-hairline bg-card px-7 pb-6 pt-9 text-center">
          <div className="flex items-center justify-center" aria-hidden>
            <Tile><BrandSymbol brand={STUDIO} className="h-6 w-auto" /></Tile>
            <motion.span initial={false} animate={{ width: joined ? 44 : 84 }} transition={MOVE} className="relative mx-2.5 h-0.5 overflow-hidden">
              <span className="absolute inset-0 bg-[repeating-linear-gradient(90deg,var(--input)_0_5px,transparent_5px_11px)]" />
              <motion.span initial={false} animate={{ scaleX: joined ? 1 : 0 }} transition={MOVE} className="absolute inset-0 origin-left bg-brand-fill" />
            </motion.span>
            <Tile><BrandSymbol brand={brand} className="h-6 w-auto" /></Tile>
          </div>
          <AnimatePresence mode="popLayout" initial={false}>
            <motion.div
              key={words.title}
              initial={{ opacity: 0, y: 10, filter: "blur(4px)" }}
              animate={{ opacity: 1, y: 0, filter: "blur(0px)" }}
              exit={{ opacity: 0, y: -8, filter: "blur(4px)", transition: { duration: DURATION.exit } }}
              transition={{ duration: 0.4, ease: EASE_OUT_EXPO }}
              className="mt-7"
              aria-live="polite"
            >
              <h1 className="text-balance text-title font-semibold tracking-[-0.01em]">{words.title}</h1>
              <p className="mt-2 text-balance text-body text-muted-foreground">{words.body}</p>
            </motion.div>
          </AnimatePresence>
          <Opens open={mayAllow && step !== "ready"}>
            <ul className="flex flex-col gap-3.5 pt-6 text-left text-body">
              {facts.map(({ icon: Icon, text }) => (
                <li key={text} className="flex gap-3.5"><Icon aria-hidden className="mt-px size-[18px] shrink-0 text-muted-foreground" strokeWidth={1.75} /><span>{text}</span></li>
              ))}
            </ul>
          </Opens>
          {error ? <p role="alert" className="mt-4 text-body text-destructive">{error}</p> : null}
          {step === "ready" ? (
            <Button asChild variant="primary" size="lg" className="mt-7 w-full"><a href={studio.href}>Open Studio</a></Button>
          ) : mayAllow ? (
            <Button variant="primary" size="lg" className="mt-7 w-full" disabled={step === "allowing"} onClick={() => step === "ask" && void press()}>
              {step === "joined" ? <><Check aria-hidden className="size-4" strokeWidth={2.25} />Allowed</> : step === "allowing" ? "Allowing…" : "Allow"}
            </Button>
          ) : null}
          <Opens open={step !== "ready"}>
            <Button asChild variant="ghost" className="mt-2"><a href={home}>{mayAllow ? "Not now" : `Go to ${brand.name}`}</a></Button>
          </Opens>
        </div>
      </main>
    </MotionConfig>
  );
}

function Tile({ children }: { children: ReactNode }) {
  return <span className="flex size-[60px] items-center justify-center rounded-[19px] border border-hairline bg-secondary text-foreground">{children}</span>;
}

/** What is no longer needed folds away, so the card gets smaller and doesn't jump. */
function Opens({ open, children }: { open: boolean; children: ReactNode }) {
  return (
    <div className={cn("grid transition-[grid-template-rows] duration-500 ease-out-expo motion-reduce:transition-none", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!open}>
      <div className="min-h-0 overflow-hidden">{children}</div>
    </div>
  );
}
