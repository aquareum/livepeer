"use client";

import type { MediaItem } from "@livepeer/api-client/types";
import { useEffect, useRef, useState, type RefObject } from "react";

/** The file types an upload accepts, as the instance's media store does. */
export const UPLOAD_TYPES = ["image/jpeg", "image/png", "image/webp", "video/mp4", "video/quicktime", "video/webm"];

/** Splits what someone gave into what can be uploaded and, when some of it can't be, what to say about the rest. */
export function sortFiles<T extends { name: string; type: string }>(files: ReadonlyArray<T>): { accepted: T[]; problem: string | null } {
  const accepted = files.filter((file) => UPLOAD_TYPES.includes(file.type));
  const refused = files.filter((file) => !accepted.includes(file));
  if (refused.length === 0) return { accepted, problem: null };
  const which = refused.length === 1 ? `“${refused[0]?.name}”` : `${refused.length} of those files`;
  return { accepted, problem: `${which} can’t be added. Use JPG, PNG, WebP, MP4, MOV or WebM.` };
}

/** A file from this device, on its way to the library or there. */
export interface DeviceFile {
  id: number;
  name: string;
  kind: "image" | "video";
  /** The file itself, to show here without reading it back from the library. */
  preview: string;
}

/**
 * Sends files from this device to the library, then hands over each one's item, in the order the files were given.
 * One that is taken out while it is sent is not handed over.
 */
export function useSendFiles(upload: ((file: File) => Promise<MediaItem>) | undefined, onItem: (item: MediaItem) => void) {
  const [sending, setSending] = useState<DeviceFile[]>([]);
  // What was sent from here, by the id of the item it became.
  const [sent, setSent] = useState<Record<string, DeviceFile>>({});
  const [problem, setProblem] = useState<string | null>(null);
  const nextId = useRef(0);
  const removed = useRef(new Set<number>());
  const handOver = useRef(onItem);
  handOver.current = onItem;

  const previews = useRef(new Set<string>());
  useEffect(() => {
    const held = previews.current;
    return () => held.forEach((preview) => URL.revokeObjectURL(preview));
  }, []);

  const take = (entry: DeviceFile) => setSending((current) => current.filter(({ id }) => id !== entry.id));

  const add = async (files: ReadonlyArray<File>) => {
    if (!upload || files.length === 0) return;
    const { accepted, problem: refused } = sortFiles(files);
    setProblem(refused);
    const started = accepted.map((file) => ({
      entry: { id: nextId.current++, name: file.name, kind: file.type.startsWith("video/") ? "video" : "image", preview: URL.createObjectURL(file) } satisfies DeviceFile,
      done: upload(file).then(
        (item) => ({ item }),
        (cause: unknown) => ({ why: cause instanceof Error && cause.message ? cause.message : "That file didn’t upload. Try again." }),
      ),
    }));
    for (const { entry } of started) previews.current.add(entry.preview);
    setSending((current) => [...current, ...started.map(({ entry }) => entry)]);
    for (const { entry, done } of started) {
      const result = await done;
      if (removed.current.delete(entry.id)) continue;
      take(entry);
      if ("item" in result) {
        const { item } = result;
        setSent((current) => ({ ...current, [item.id]: entry }));
        handOver.current(item);
      } else setProblem(files.length > 1 ? `“${entry.name}”: ${result.why}` : result.why);
    }
  };

  const remove = (entry: DeviceFile) => {
    removed.current.add(entry.id);
    take(entry);
  };

  return { sending, sent, problem, add, remove, clearProblem: () => setProblem(null) };
}

/**
 * Takes files dropped anywhere on the page, and says whether some are being held over it. Something dragged from the
 * page itself is left alone. While `target` can't be used, a file is still kept from opening in place of the app.
 */
export function useFileDrop(target: RefObject<HTMLElement | null>, onFiles: ((files: File[]) => void) | null): boolean {
  const [over, setOver] = useState(false);
  const latest = useRef(onFiles);
  latest.current = onFiles;
  const listens = onFiles !== null;

  useEffect(() => {
    if (!listens) return;
    let ours = false;
    const usable = () => target.current !== null && !target.current.closest("[inert]");
    const carriesFiles = (event: DragEvent) => !ours && (event.dataTransfer?.types.includes("Files") ?? false);
    const events = new AbortController();
    const on = <K extends "dragstart" | "dragend" | "dragover" | "dragleave" | "drop">(name: K, run: (event: DragEvent) => void) => addEventListener(name, run, { signal: events.signal });

    on("dragstart", () => (ours = true));
    on("dragend", () => (ours = false));
    on("dragover", (event) => {
      // Something nearer the pointer takes it.
      if (!carriesFiles(event) || event.defaultPrevented) return;
      event.preventDefault();
      const can = usable();
      if (event.dataTransfer) event.dataTransfer.dropEffect = can ? "copy" : "none";
      setOver(can);
    });
    // Leaving for nothing is leaving the window.
    on("dragleave", (event) => {
      if (event.relatedTarget === null) setOver(false);
    });
    on("drop", (event) => {
      setOver(false);
      if (!carriesFiles(event) || event.defaultPrevented) return;
      event.preventDefault();
      if (usable()) latest.current?.([...(event.dataTransfer?.files ?? [])]);
    });
    return () => {
      events.abort();
      setOver(false);
    };
  }, [listens, target]);

  return over;
}
