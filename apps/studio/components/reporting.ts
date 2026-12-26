import type { ResultReporting } from "@livepeer/user-app";

import { reportReplyAction, reportResultAction } from "@/lib/actions";

/** How a signed-in person reports something made here, to the people who run `instanceName`. */
export const resultReporting = (instanceName: string): ResultReporting => ({
  instanceName,
  report: async (mediaId, reason, note) => {
    await reportResultAction(mediaId, reason, note);
  },
  reportReply: async (reply, reason, note) => {
    await reportReplyAction(reply, reason, note);
  },
});
