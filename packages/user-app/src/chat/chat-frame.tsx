import type { UserMessage } from "@livepeer/api-client/types";
import type { ReactNode } from "react";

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

/** What the person sent, and who it put on screen. */
export function SentMessage({ message: { text, cast } }: { message: Pick<UserMessage, "text" | "cast"> }) {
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
      <p className="whitespace-pre-wrap rounded-[14px] bg-secondary px-4 py-2.5 text-lead text-secondary-foreground">{text}</p>
    </div>
  );
}
