package org.livepeer.app.reporting

import org.livepeer.app.generated.ReportReason

/** The reasons a person can choose, in the order the report tray lists them. */
val REPORT_REASONS = listOf(ReportReason.Sexual, ReportReason.Hateful, ReportReason.Violent, ReportReason.Impersonation, ReportReason.Spam, ReportReason.Other)

/** The longest note a report carries; the instance cuts anything longer. */
const val REPORT_NOTE_LIMIT = 500

val ReportReason.label: String
    get() = when (this) {
        ReportReason.Sexual -> "Sexual content"
        ReportReason.Hateful -> "Hateful or harassing"
        ReportReason.Violent -> "Violent or dangerous"
        ReportReason.Impersonation -> "Pretends to be a real person"
        ReportReason.Spam -> "Spam or a scam"
        ReportReason.Other, ReportReason.Unknown -> "Something else"
    }
