"use client";

import type { MediaItem, Offering } from "@livepeer/api-client/types";
import { Button, Popover, PopoverContent, PopoverTrigger, cn } from "@livepeer/ui";
import { Clapperboard, Download, Ellipsis, Flag, MessageCircle, Trash2, Users, Wrench, type LucideIcon } from "lucide-react";
import { useState } from "react";

import { offeringLabel } from "../lib/offering";
import { resultReportTitle } from "../reporting/result-report";
import { downloadName } from "../studio/download-name";

export interface LookWordsProps {
  item: MediaItem;
  beside: boolean;
  mediaActions: ReadonlyArray<Offering>;
  onOpenInStudio: () => void;
  onUseInChat: () => void;
  onRunAction: (app: string) => void;
  /** Absent where there is nowhere to report to, and for something that was uploaded. */
  onReport: (() => void) | undefined;
  /** Shares it, or takes it back. False when that failed. Absent where there is nobody to share with, or it isn't theirs. */
  onShare: (() => Promise<boolean>) | undefined;
  /** False when it couldn't be deleted. Absent for what isn't theirs. */
  onDelete: (() => Promise<boolean>) | undefined;
}

/* The room is dark in both themes, so what is pressed in it is white in both. */
const MAIN = "h-11 bg-white px-5 text-[#161617] hover:bg-white/88";
const QUIET = "h-11 bg-white/12 text-white hover:bg-white/20";

function MenuRow({ icon: Icon, tone, onClick, children }: { icon: LucideIcon; tone?: "destructive"; onClick: () => void; children: string }) {
  return (
    <button type="button" onClick={onClick} className={cn("flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-left text-body font-medium transition-colors duration-150 hover:bg-hover [&_svg]:size-4", tone === "destructive" ? "text-destructive" : "text-foreground [&_svg]:text-muted-foreground")}>
      <Icon aria-hidden />{children}
    </button>
  );
}

/** What is said about something being looked at, and what can be done with it. */
export function LookWords({ item, beside, mediaActions, onOpenInStudio, onUseInChat, onRunAction, onReport, onShare, onDelete }: LookWordsProps) {
  const [asking, setAsking] = useState<"no" | "sure" | "deleting" | "failed">("no");
  const [menu, setMenu] = useState(false);
  const [sharing, setSharing] = useState<"no" | "busy" | "failed">("no");
  const file = item.video ?? (item.kind === "image" ? item.image : null);
  // Something made from words alone is titled with the first of them, so all of them stand in for the title.
  const { title, description } = item;
  const whole = description.startsWith(title.replace(/…$/, ""));
  const about = [item.duration_seconds ? `${item.duration_seconds} seconds` : null, item.made_by ? `${item.source === "upload" ? "Added" : "Made"} by ${item.made_by}` : null].filter(Boolean).join(" · ");
  // Under a picture there is only room for the question.
  const brief = asking !== "no" && !beside;
  const choose = (run: () => void) => () => {
    setMenu(false);
    run();
  };

  return (
    <div className={cn("flex flex-col gap-1", beside ? "items-start text-left" : "items-center text-center")}>
      <h2 className={cn("line-clamp-3 text-balance font-semibold [overflow-wrap:anywhere]", beside ? "text-[28px] leading-[34px] tracking-[-0.022em]" : "text-[17px] leading-6 tracking-[-0.012em]")}>{whole ? description : title}</h2>
      {!brief && description && !whole ? <p className={cn("text-white/70 [overflow-wrap:anywhere]", beside ? "text-pretty line-clamp-[8] text-[15px] leading-[23px]" : "text-balance line-clamp-3 max-w-[520px] text-[13px] leading-[19px]")}>{description}</p> : null}
      {!brief && about ? <p className="text-[13px] leading-[19px] tabular-nums text-white/55">{about}</p> : null}
      {sharing === "failed" ? <p role="alert" className="mt-2 text-[13px] leading-[19px] text-white">{item.shared ? "It’s still shared. Try again." : "It wasn’t shared. Try again."}</p> : null}
      {asking === "no" ? (
        <div className={cn("flex gap-2", beside ? "mt-5" : "mt-3")}>
          <Button className={MAIN} onClick={onOpenInStudio}><Clapperboard />Open in Create</Button>
          {onShare ? (
            <Button className={QUIET} disabled={sharing === "busy"} onClick={() => {
              setSharing("busy");
              void onShare().catch(() => false).then((done) => setSharing(done ? "no" : "failed"));
            }}><Users />{item.shared ? "Stop sharing" : "Share"}</Button>
          ) : null}
          {file ? <Button asChild className={cn(QUIET, "w-11 px-0")}><a href={file} download={downloadName({ words: item.title, video: item.kind === "video" })} aria-label="Download" title="Download"><Download /></a></Button> : null}
          <Popover open={menu} onOpenChange={setMenu}>
            <PopoverTrigger asChild><Button className={cn(QUIET, "w-11 px-0")} aria-label="More" title="More"><Ellipsis /></Button></PopoverTrigger>
            <PopoverContent align="end" className="w-56">
              <MenuRow icon={MessageCircle} onClick={choose(onUseInChat)}>Ask about it</MenuRow>
              {item.kind === "image" ? null : mediaActions.map(({ app }) => <MenuRow key={app} icon={Wrench} onClick={choose(() => onRunAction(app))}>{offeringLabel(app)}</MenuRow>)}
              {onReport ? <MenuRow icon={Flag} onClick={choose(onReport)}>{resultReportTitle(item.kind)}</MenuRow> : null}
              {onDelete ? <MenuRow icon={Trash2} tone="destructive" onClick={choose(() => setAsking("sure"))}>Delete</MenuRow> : null}
            </PopoverContent>
          </Popover>
        </div>
      ) : (
        <div role="group" aria-label="Delete" className={beside ? "mt-5" : "mt-3"}>
          <p role={asking === "failed" ? "alert" : undefined} className="max-w-[420px] text-pretty text-[13px] leading-[19px] text-white">
            {asking === "failed" ? "It wasn’t deleted. Try again." : onShare && item.shared ? "Delete this? It goes for everyone you shared it with, and can’t be brought back." : "Delete this from your library? It can’t be brought back."}
          </p>
          <div className={cn("mt-3 flex gap-2", beside ? "" : "justify-center")}>
            <Button className={QUIET} autoFocus onClick={() => setAsking("no")}>Keep it</Button>
            <Button variant="destructive" className="h-11" disabled={asking === "deleting"} onClick={() => {
              setAsking("deleting");
              void onDelete?.().catch(() => false).then((gone) => !gone && setAsking("failed"));
            }}>Delete</Button>
          </div>
        </div>
      )}
    </div>
  );
}
