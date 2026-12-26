import type { ResultReporting } from "@livepeer/user-app";

import { reportReplyAction, reportResultAction } from "@/lib/actions";

/** How a signed-in person reports something made here, to the people who run `instanceName`. */
export const resultReporting = (instanceName: string): ResultReporting => ({
  instanceName,
  report: (mediaId, reason, note) => reportResultAction(mediaId, reason, note),
  reportReply: (reply, reason, note) => reportReplyAction(reply, reason, note),
});
