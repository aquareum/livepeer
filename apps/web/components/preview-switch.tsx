"use client";

import { Popover, PopoverContent, PopoverTrigger, cn } from "@livepeer/ui";
import { Check, ChevronUp } from "lucide-react";
import { useTransition } from "react";

import { switchPreviewAction, switchRoleAction } from "@/lib/auth/actions";
import type { Role } from "@/lib/auth/types";
import { PREVIEW_CASES, type PreviewCase } from "@/lib/preview-cases";

export interface PreviewSwitchProps {
  /** The use case on screen; null for the instance's own config. */
  preview: PreviewCase | null;
  /** False with engine keys, when only the role can be switched. */
  cases: boolean;
  /** The signed-in person's role; null for a guest. */
  role: Role | null;
  /** Whether people with no role here are customers, or teammates. */
  customers: boolean;
}

const ROW = "flex w-full items-start gap-2 rounded-field px-2 py-1.5 text-left transition-colors hover:bg-hover disabled:opacity-60";

function Option({ chosen, disabled, onClick, label, about }: { chosen: boolean; disabled: boolean; onClick: () => void; label: string; about?: string }) {
  return (
    <button type="button" aria-pressed={chosen} disabled={disabled} onClick={onClick} className={ROW}>
      <Check aria-hidden className={cn("mt-0.5 size-3.5 shrink-0", chosen ? "" : "invisible")} />
      <span className="min-w-0">
        <span className="block text-[13px] font-medium leading-[18px]">{label}</span>
        {about ? <span className="block text-[11px] leading-[15px] text-muted-foreground">{about}</span> : null}
      </span>
    </button>
  );
}

/**
 * Development only: look at the instance as each use case would have it, and as whoever would be signed in.
 * Never rendered for end users, and the use cases only on a server with sample data.
 */
export function PreviewSwitch({ preview, cases, role, customers }: PreviewSwitchProps) {
  const [pending, start] = useTransition();
  const current = PREVIEW_CASES.find((entry) => entry.id === preview)?.label ?? "This config";
  // A full load: the other use case may not have the page that is open, nor the shell around it.
  const go = (work: () => Promise<void>) => start(async () => { await work(); window.location.assign("/"); });
  const other = customers ? "A customer" : "A teammate with no role";
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" className="fixed bottom-[132px] right-3 z-50 inline-flex h-8 items-center gap-2 rounded-full border border-hairline bg-popover px-3 text-[12px] text-foreground shadow-float md:bottom-4 md:right-[124px]">
          <span className="text-muted-foreground">Preview</span>
          {cases ? current : null}
          {role ? <span className="text-muted-foreground">{role === "operator" ? "as owner" : customers ? "as customer" : "as teammate"}</span> : null}
          <ChevronUp aria-hidden className="size-3.5 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent side="top" align="end" className="w-[292px]">
        {cases ? (
          <>
            <p className="px-2 pb-1 pt-1 text-[11px] font-medium text-subtle-foreground">Use case</p>
            {PREVIEW_CASES.map((entry) => (
              <Option key={entry.id} chosen={preview === entry.id} disabled={pending} label={entry.label} about={entry.about} onClick={() => go(() => switchPreviewAction(entry.id))} />
            ))}
            <Option chosen={preview === null} disabled={pending} label="This instance's config" onClick={() => go(() => switchPreviewAction(null))} />
          </>
        ) : null}
        {cases && role === "operator" ? (
          <a href="/console?start=1" className={ROW}>
            <span aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            <span className="min-w-0">
              <span className="block text-[13px] font-medium leading-[18px]">Console, on its first day</span>
              <span className="block text-[11px] leading-[15px] text-muted-foreground">Home before anything is funded or run.</span>
            </span>
          </a>
        ) : null}
        {role ? (
          <>
            <p className="px-2 pb-1 pt-2 text-[11px] font-medium text-subtle-foreground">Signed in as</p>
            <Option chosen={role === "operator"} disabled={pending} label="The owner" onClick={() => go(() => switchRoleAction("operator"))} />
            <Option chosen={role === "user"} disabled={pending} label={other} onClick={() => go(() => switchRoleAction("user"))} />
          </>
        ) : (
          <p className="px-2 py-2 text-[12px] text-muted-foreground">You&rsquo;re looking as a guest. Sign in to see the rest.</p>
        )}
      </PopoverContent>
    </Popover>
  );
}
