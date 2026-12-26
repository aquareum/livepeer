package org.livepeer.app.reporting

import androidx.compose.runtime.Composable
import androidx.compose.runtime.compositionLocalOf
import org.livepeer.app.api.ApiError
import org.livepeer.app.generated.AgentMessage
import org.livepeer.app.generated.AgentMessageState
import org.livepeer.app.generated.Api
import org.livepeer.app.generated.Conversation
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Message
import org.livepeer.app.generated.ReportReason
import kotlinx.coroutines.CancellationException

/** One of the agent's replies, with the message it answers. */
data class ReplyToReport(val conversationId: String, val messageId: String, val text: String, val asked: String?)

/** A finished reply as it can be reported, with what it answers. Null while it is being written, or when it says nothing. */
fun Conversation.replyToReport(turn: AgentMessage): ReplyToReport? {
    val text = turn.text?.takeIf { it.isNotBlank() && turn.state == AgentMessageState.Done } ?: return null
    val asked = messages.takeWhile { (it as? Message.Agent)?.value?.id != turn.id }.filterIsInstance<Message.User>().lastOrNull()
    return ReplyToReport(id, turn.id, text, asked?.value?.text)
}

/** How something made here is reported to the people who run the instance. */
class ResultReporting(private val api: Api, private val instanceName: String) {
    /** Sends a report of a library item. Null once it's received, or what the person is told instead. */
    suspend fun report(mediaId: String, reason: ReportReason, note: String): String? = failure { api.reportResult(mediaId, reason.value, note.trim().ifEmpty { null }) }

    /** Sends a report of a reply, with its words: the instance may no longer have the chat. Null once it's received, or what the person is told instead. */
    suspend fun report(reply: ReplyToReport, reason: ReportReason, note: String): String? =
        failure { api.reportReply(reply.conversationId, reply.messageId, reason.value, note.trim().ifEmpty { null }, reply.text, reply.asked) }

    private suspend fun failure(send: suspend () -> Unit): String? = try {
        send()
        null
    } catch (error: CancellationException) {
        throw error
    } catch (error: Exception) {
        // A rule turned it away, and the instance says which.
        if (error is ApiError && error.status == 409) error.message else REPORT_DIDNT_SEND
    }

    /** What a person is told before they report something of their own: a result is private until they do. */
    fun note(kind: MediaKind): String =
        "The people who run $instanceName will be able to open this ${kind.thing} and read the words it was made from, until they've decided. Your name isn't shown."

    val thanks: String get() = "Thanks. The people who run $instanceName will look at it. It stays in your library unless you or they delete it."

    val replyNote: String get() = "The people who run $instanceName will be able to read this reply and the message it answers, until they've decided. Your name isn't shown."
    val replyThanks: String get() = "Thanks. The people who run $instanceName will look at it. It stays in this chat unless you delete the chat."

    companion object {
        const val REPLY_TITLE = "Report this reply"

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

/** The report tray's contents for one of the agent's replies, under [ResultReporting.REPLY_TITLE]. */
@Composable
fun ReplyReportForm(reporting: ResultReporting, reply: ReplyToReport, close: () -> Unit) =
    ReportForm(reporting.replyThanks, { reason, words -> reporting.report(reply, reason, words) }, close, reporting.replyNote)
