import "server-only";

import { characters } from "../characters";
import { storeOver } from "../data/database";
import { ADMIN_PATHS } from "../admin-paths";
import type { ReportDesk } from "./filing";
import { reportedLibrary } from "./library";
import { moderation as build, type Moderation } from "./moderation";
import { postgresModerationStore } from "./postgres";
import { resultReports as buildResults, type ResultReports } from "./results";
import { postgresResultReportStore } from "./results-postgres";

const store = storeOver(postgresModerationStore);
const resultStore = storeOver(postgresResultReportStore);

/** The instance's reports, blocks and characters taken down. Kept characters are followed by their maker's id. */
export function moderation(): Moderation {
  return build(store(), characters());
}

/** Reports of what people made here. The operator opens a file through the console, where the report and their role are checked each time. */
export function resultReports(): ResultReports {
  return buildResults(resultStore(), reportedLibrary, (id) => `${ADMIN_PATHS.reports}/results/${id}/file`);
}

/** Both kinds of report, to count or file one. */
export const reportDesk = (): ReportDesk => ({ moderation: moderation(), results: resultReports() });
