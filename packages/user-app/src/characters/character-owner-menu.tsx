"use client";

import type { Character } from "@livepeer/api-client/types";
import { Button, cn, Popover, PopoverClose, PopoverContent, PopoverTrigger, Sheet } from "@livepeer/ui";
import { MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { useState } from "react";

import { useLink } from "../shell/link";

export interface CharacterOwnerMenuProps {
  character: Character;
  editHref: string;
  /** Deletes the character and leaves the page. */
  remove: () => Promise<void>;
}

/** Edit and Delete for a person's own character, where Report and Block sit on someone else's. */
export function CharacterOwnerMenu({ character, editHref, remove }: CharacterOwnerMenuProps) {
  const Link = useLink();
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const item = "flex h-9 w-full items-center gap-2.5 rounded-field px-2.5 text-left text-body transition-colors hover:bg-hover focus-visible:bg-hover outline-none [&_svg]:size-4";

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      await remove();
    } catch {
      setError(`${character.name} wasn't deleted. Check your connection and try again.`);
      setBusy(false);
    }
  };

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`More for ${character.name}`}><MoreHorizontal /></Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-[220px]">
          <Link href={editHref} className={item}><Pencil />Edit {character.name}</Link>
          <PopoverClose asChild>
            <button type="button" className={cn(item, "text-destructive")} onClick={() => setDeleting(true)}><Trash2 />Delete {character.name}…</button>
          </PopoverClose>
        </PopoverContent>
      </Popover>

      <Sheet
        open={deleting}
        onOpenChange={(next) => { setDeleting(next); if (!next) setError(null); }}
        title={`Delete ${character.name}?`}
        description={`${character.name} goes for good. What you made with them stays in your library. This can't be undone.`}
      >
        {error ? <p role="alert" className="mb-3 text-caption text-destructive">{error}</p> : null}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={() => setDeleting(false)}>Keep {character.name}</Button>
          <Button variant="destructive" className="flex-1" disabled={busy} onClick={confirm}>{busy ? "Deleting…" : "Delete"}</Button>
        </div>
      </Sheet>
    </>
  );
}
