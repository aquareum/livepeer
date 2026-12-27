import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

/** One thing that is set, in a card of them: what it is, how it stands, and the button that changes it. */
export function SettingRow({ icon: Icon, title, badge, about, value, action, live = false }: { icon: LucideIcon; title: string; badge?: ReactNode; about: ReactNode; value?: ReactNode; action?: ReactNode; /** Whether `about` tells of something under way. */ live?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-3 px-5 py-4">
      <Icon aria-hidden className="size-5 shrink-0 self-start text-muted-foreground" strokeWidth={1.75} />
      <div className="min-w-0 flex-1 basis-52">
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] font-medium leading-5">{title}{badge}</p>
        <p role={live ? "status" : undefined} className="text-[13px] leading-5 text-muted-foreground">{about}</p>
      </div>
      <div className="flex shrink-0 items-center gap-4 text-[13px] max-sm:pl-8">{value}{action}</div>
    </div>
  );
}
