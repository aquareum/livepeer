import "server-only";

import { deleteStoredMedia, listStoredMedia } from "@livepeer/api-client";

import { mockMode } from "../auth/secret";
import { characters } from "../characters";
import { generationStore } from "../generations";
import { media } from "../media";
import type { ReportedLibrary } from "./results";

/** The instance's libraries, for a report. On sample data what is made is the sample library's, and is looked for there. */
export const reportedLibrary: ReportedLibrary = {
  async open({ mediaId, workspaceId }) {
    const file = await media().find(mediaId);
    if (file) {
      const address = await media().urlFor(mediaId);
      return { prompt: file.prompt, file: address ? { kind: file.kind, address } : null };
    }
    const sample = mockMode() ? listStoredMedia({}, workspaceId).find((item) => item.id === mediaId) : undefined;
    if (!sample) return null;
    const shown = sample.video ? { kind: "video" as const, address: sample.video } : sample.image ? { kind: "image" as const, address: sample.image } : null;
    return { prompt: sample.prompt, file: shown };
  },
  async remove({ mediaId, workspaceId, reporter }) {
    const file = await media().find(mediaId);
    if (!file) {
      if (mockMode()) deleteStoredMedia(mediaId, workspaceId);
      return;
    }
    // A personal library's owner is the only one who could report from it, so the reporter is whose it is.
    if (!(await media().remove({ userId: reporter ?? file.added_by, workspaceId }, mediaId))) return;
    await generationStore()?.deleteMade(mediaId);
    // A file that is gone is no character's picture any more.
    await characters()?.dropPicture(file.added_by, mediaId);
  },
};
