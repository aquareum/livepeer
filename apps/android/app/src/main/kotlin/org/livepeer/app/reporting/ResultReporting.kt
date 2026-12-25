package org.livepeer.app.reporting

import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import org.livepeer.app.generated.Api
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.ReportReason
import kotlinx.coroutines.CancellationException

/** How something made here is reported to the people who run the instance. */
class ResultReporting(private val api: Api, private val instanceName: String) {
    /** Sends a report of a library item. True once it's received. */
    suspend fun report(mediaId: String, reason: ReportReason, note: String): Boolean = try {
        api.reportResult(mediaId, reason.value, note.trim().ifEmpty { null })
        true
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        false
    }

    /** What a person is told before they report something of their own: a result is private until they do. */
    fun note(kind: MediaKind): String =
        "The people who run $instanceName will be able to open this ${kind.thing} and read the words it was made from, until they've decided. Your name isn't shown."

    val thanks: String get() = "Thanks. The people who run $instanceName will look at it. It stays in your library unless you or they delete it."

    companion object {
        fun title(kind: MediaKind): String = "Report this ${kind.thing}"
    }
}

private val MediaKind.thing: String
    get() = when (this) {
        MediaKind.Image -> "picture"
        MediaKind.Video -> "video"
        MediaKind.Audio -> "audio clip"
        MediaKind.Unknown -> "result"
    }

/** Null for a guest, who has nobody to report as. */
val LocalResultReporting = compositionLocalOf<ResultReporting?> { null }

/** The report tray's contents for something made here, under [ResultReporting.title]. */
@Composable
fun ResultReportForm(reporting: ResultReporting, mediaId: String, kind: MediaKind, close: () -> Unit) =
    ReportForm(reporting.thanks, { reason, words -> reporting.report(mediaId, reason, words) }, close, reporting.note(kind))
