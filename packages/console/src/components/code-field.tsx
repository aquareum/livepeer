import { cn } from "@livepeer/ui";
import { useState } from "react";

const LENGTH = 6;

/** Six boxes for a code that was sent to someone. It is one field, so that a phone can fill it in and it can be pasted. */
export function CodeField({ label, value, disabled, onChange, onFull }: { label: string; value: string; disabled: boolean; onChange: (code: string) => void; /** Told as soon as the last digit is there. */ onFull: (code: string) => void }) {
  const [focused, setFocused] = useState(false);
  const type = (typed: string) => {
    const code = typed.replace(/\D/g, "").slice(0, LENGTH);
    onChange(code);
    if (code.length === LENGTH && code !== value) onFull(code);
  };
  return (
    <div className={cn("relative transition-opacity duration-200", disabled && "opacity-50")}>
      <div aria-hidden className="grid grid-cols-6 gap-2">
        {Array.from({ length: LENGTH }, (_, at) => (
          <span key={at} className={cn("grid h-14 place-items-center rounded-2xl border bg-muted text-[22px] font-medium tabular-nums transition-colors duration-200", focused && at === Math.min(value.length, LENGTH - 1) ? "border-foreground" : "border-hairline")}>{value[at]}</span>
        ))}
      </div>
      {/* Over the boxes and unseen, so that a press anywhere on them is a press on the field. */}
      <input aria-label={label} value={value} readOnly={disabled} onChange={(event) => type(event.target.value)} onFocus={() => setFocused(true)} onBlur={() => setFocused(false)} inputMode="numeric" autoComplete="one-time-code" autoFocus className="absolute inset-0 size-full cursor-text rounded-2xl text-[16px] opacity-0" />
    </div>
  );
}
