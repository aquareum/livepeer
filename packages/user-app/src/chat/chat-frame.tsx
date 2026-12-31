import type { AttachedMedia, UserMessage } from "@livepeer/api-client/types";
import type { ReactNode } from "react";

import { cn } from "@livepeer/ui";

import { MediaStill } from "../media/media-still";

/** What a conversation's composer asks for. */
export const NEXT_MESSAGE = "Ask for a change, or the next shot…";

/** A conversation's page: what was said, scrolling, over the composer. */
export function ChatFrame({ behind, children, foot }: { /** What is still on the floor behind it. */ behind?: ReactNode; children: ReactNode; foot: ReactNode }) {
  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {behind}
      <div className="relative flex-1 overflow-y-auto">
        <div className="mx-auto flex w-full max-w-[768px] flex-col gap-8 px-4 pb-10 pt-8 md:px-6">{children}</div>
      </div>
      <div className="relative mx-auto w-full max-w-[768px] px-4 pb-4 md:px-6 md:pb-6">{foot}</div>
    </div>
  );
}

/** How large what was attached is shown, by its shape. */
const ATTACHED: Record<AttachedMedia["aspect"], string> = { "16:9": "aspect-video w-48", "9:16": "aspect-[9/16] w-24", "1:1": "aspect-square w-32" };

/** What the person sent, what they attached to it, and who it put on screen. */
export function SentMessage({ message: { text, cast, attachments = [] } }: { message: Pick<UserMessage, "text" | "cast" | "attachments"> }) {
  return (
    <div className="ml-auto flex max-w-[80%] flex-col items-end gap-1.5">
      {cast ? (
        <span className="inline-flex items-center gap-1.5 text-caption text-muted-foreground">
          {cast.image ? (
            // eslint-disable-next-line @next/next/no-img-element -- a small, already-cached portrait
            <img src={cast.image} alt="" className="size-5 rounded-full object-cover" />
          ) : null}
          With {cast.name}
        </span>
      ) : null}
      {attachments.length > 0 ? (
        <ul className="flex flex-wrap justify-end gap-1.5">
          {attachments.map((item) => (
            <li key={item.id} title={item.title} className={cn("relative max-w-full overflow-hidden rounded-[14px] bg-secondary", ATTACHED[item.aspect])}>
              {item.image ? (
                // eslint-disable-next-line @next/next/no-img-element -- the person's own file, shown as it is, with nothing shading it
                <img src={item.image} alt={item.title} className="absolute inset-0 size-full object-cover" />
              ) : (
                <>
                  <MediaStill image={null} video={item.video} artwork={item.artwork} still eager />
                  <span className="sr-only">{item.title}</span>
                </>
              )}
            </li>
          ))}
        </ul>
      ) : null}
      <p className="whitespace-pre-wrap rounded-[14px] bg-secondary px-4 py-2.5 text-lead text-secondary-foreground">{text}</p>
    </div>
  );
}
