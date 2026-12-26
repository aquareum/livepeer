package org.livepeer.app.console

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import coil3.compose.AsyncImage
import coil3.compose.LocalPlatformContext
import coil3.request.CachePolicy
import coil3.request.ImageRequest
import org.livepeer.app.design.VideoStage
import org.livepeer.app.design.absolute
import org.livepeer.app.generated.Radius
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.BasicText
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import kotlinx.coroutines.launch
import org.livepeer.app.reporting.label
import org.livepeer.app.design.LoadFailure
import org.livepeer.app.design.LocalPalette
import org.livepeer.app.design.SecondaryButton
import org.livepeer.app.design.style
import org.livepeer.app.generated.CharacterReport
import org.livepeer.app.generated.CharacterReportState
import org.livepeer.app.generated.ReportReason
import org.livepeer.app.generated.TypeSize

/** Reports as a queue: what is waiting, longest first, then what was decided. Who reported is never shown. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ReportsScreen(model: ReportsModel, onBack: (() -> Unit)?, open: (Report) -> Unit) {
    val state by model.state.collectAsStateWithLifecycle()
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val now = rememberNow(60_000)
    var refreshing by remember { mutableStateOf(false) }

    ConsolePage("Reports", onBack) {
        PullToRefreshBox(isRefreshing = refreshing, onRefresh = { scope.launch { refreshing = true; model.load(); refreshing = false } }, modifier = Modifier.fillMaxSize()) {
            LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(bottom = 16.dp)) {
                when (val phase = state.phase) {
                    Phase.Loading -> item(key = "loading") {
                        StandIn { repeat(4) { ReportRow(REPORT_PLACEHOLDER, now); RowRule(36.dp) } }
                    }
                    is Phase.Failed -> item(key = "failed") { LoadFailure(phase.message, Modifier.padding(top = 32.dp)) { scope.launch { model.load() } } }
                    Phase.Loaded -> {
                        val waiting = state.waiting
                        val decided = state.decided
                        if (waiting.isEmpty()) item(key = "empty") { EmptyLine("No reports are waiting.", Modifier.padding(vertical = 40.dp)) } else rows(waiting, now, open)
                        if (decided.isNotEmpty()) {
                            item(key = "decided") {
                                BasicText("Decided", style = TypeSize.Caption.style(FontWeight.Medium).copy(color = palette.mutedForeground), modifier = Modifier.padding(horizontal = 16.dp).padding(top = 24.dp, bottom = 4.dp).semantics { heading() })
                            }
                            rows(decided, now, open)
                        }
                    }
                }
            }
        }
    }
}

private fun LazyListScope.rows(reports: List<Report>, now: Long, open: (Report) -> Unit) {
    // A decided report is a different row from the waiting one it was, not the same row moved.
    items(reports, key = { it.rowKey }) { report ->
        Box(Modifier.rowPress { open(report) }) { ReportRow(report, now) }
        RowRule(36.dp)
    }
}

/** One report: what it is about and when, the reason and what is behind it in mono, then the reporter's own words. */
@Composable
fun ReportRow(report: Report, now: Long) {
    val palette = LocalPalette.current
    val large = largeText()
    val open = report.open
    val title: @Composable (Modifier) -> Unit = { Words(report.name, TypeSize.Lead.style(FontWeight.Medium).copy(color = palette.foreground), it, maxLines = if (large) Int.MAX_VALUE else 1) }
    val at: @Composable () -> Unit = { Words(ConsoleFormat.millis(report.createdAt)?.let { ConsoleFormat.clock(it, now) }.orEmpty(), TypeSize.Caption.style(mono = true).copy(color = palette.subtleForeground)) }

    Row(Modifier.fillMaxWidth().heightIn(min = 60.dp).semantics(mergeDescendants = true) {}.padding(horizontal = 16.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
        LeadingDot(if (open) Tone.Ink else Tone.Quiet)
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            if (large) {
                title(Modifier)
                at()
            } else {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    title(Modifier.weight(1f))
                    at()
                }
            }
            Words(
                buildAnnotatedString {
                    withStyle(SpanStyle(color = if (open) palette.foreground else palette.mutedForeground)) { append(if (open) report.reason.label else report.word) }
                    append("$FACT_GAP${report.origin}")
                },
                TypeSize.Caption.style(mono = true).copy(color = palette.mutedForeground),
            )
            report.note?.takeIf { open && it.isNotEmpty() }?.let { note ->
                Words("“$note”", TypeSize.Body.style().copy(color = palette.mutedForeground), Modifier.padding(top = 2.dp), maxLines = if (large) Int.MAX_VALUE else 2)
            }
        }
    }
}

/**
 * One report, and what an operator can do about it. Each choice opens a tray that says what will happen;
 * nothing changes here until the instance has done it.
 */
@Composable
fun ReportDetailScreen(model: ReportsModel, id: String, onBack: () -> Unit) {
    val state by model.state.collectAsStateWithLifecycle()
    val palette = LocalPalette.current
    val instance = LocalInstanceName.current
    val mayChange = LocalConsoleMayChange.current
    var change by remember { mutableStateOf<ConsoleChange?>(null) }
    // The report as it was when the page opened, kept in case the queue no longer lists it.
    var last by remember { mutableStateOf(state.report(id)) }
    val current = state.report(id)
    LaunchedEffect(current) { if (current != null) last = current }
    val report = current ?: last

    DetailPage("Report", onBack) {
        if (report == null) return@DetailPage
        DetailHeader(report.name, if (report.open) Tone.Ink else if (report.takenAway) Tone.Bad else Tone.Quiet, report.word)
        if (report is Report.OfResult && report.open && mayChange) ReportedThing(report, model)
        report.note?.takeIf { it.isNotEmpty() }?.let { WordsSection("In their words", "“$it”") }
        ConsoleSection("Report") {
            FactRow("Reason", report.reason.label)
            when (report) {
                is Report.OfCharacter -> {
                    RowRule()
                    FactRow("Character", report.report.characterSlug, copies = true)
                    RowRule()
                    FactRow("Author", report.report.author, copies = true)
                }
                is Report.OfResult -> {
                    report.report.app?.let { RowRule(); FactRow("Made with", ConsoleFormat.appName(it)) }
                    report.report.sentWith?.let { key ->
                        RowRule()
                        FactRow("Reported through", "API key “${key.name}”")
                        (key.accountName ?: key.accountId)?.let { RowRule(); FactRow("Key belongs to", it, copies = true) }
                    }
                    report.report.endUser?.let { RowRule(); FactRow("Their id for who reported it", it, copies = true) }
                }
            }
            ConsoleFormat.millis(report.createdAt)?.let { RowRule(); FactRow("Reported", ConsoleFormat.moment(it)) }
        }
        if (report.open && !mayChange) {
            ViewerLine("decide a report")
        } else if (report.open) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                for (choice in report.choices(instance)) {
                    val pick = { change = ConsoleChange(choice.title, choice.message, choice.action, choice.destructive) { model.decide(report, choice.outcome, instance) } }
                    if (choice.destructive) OutlineDestructiveButton(choice.action, pick) else SecondaryButton(choice.action, onClick = pick)
                }
            }
        }
    }
    change?.let { ChangeTray(it) { change = null } }
}

/** One thing an operator can decide, with what its tray says will happen. */
data class ReportChoice(val outcome: ReportOutcome, val action: String, val title: String, val message: String, val destructive: Boolean = false)

/** What can be decided about a report now. A reply, or a result that is gone, leaves nothing to delete. */
fun Report.choices(instance: String): List<ReportChoice> = when (this) {
    is Report.OfCharacter -> listOf(
        ReportChoice(ReportOutcome.Dismissed, "Keep it up", "Keep $name up?", "It stays on $instance for everyone, and this report is closed."),
        ReportChoice(ReportOutcome.Hidden, "Take it down", "Take $name down?", "No one on $instance will see it again, and its other open reports close. Its author keeps their other characters.", destructive = true),
    )
    is Report.OfResult -> when {
        isReply -> listOf(ReportChoice(ReportOutcome.Dismissed, "Close the report", "Close this report?", "The reply stays in the chat it was given in. Its words are erased from the report."))
        !report.there -> listOf(ReportChoice(ReportOutcome.Dismissed, "Close the report", "Close this report?", "There is nothing left to open or delete."))
        else -> listOf(
            ReportChoice(ReportOutcome.Dismissed, "Leave it", "Leave this $thing?", "It stays in the library it is in, and this report is closed. You can't open it again."),
            ReportChoice(ReportOutcome.Removed, "Delete it", "Delete this $thing?", "It goes from the library it was made in, for everyone who uses that library, and can't be brought back. Its other open reports close.", destructive = true),
        )
    }
}

/** What was reported, for as long as it can be opened: a reply's words, or a file that shows only when asked for. */
@Composable
private fun ReportedThing(entry: Report.OfResult, model: ReportsModel) {
    val report = entry.report
    if (!report.there) {
        PlainLine(if (entry.isReply) "Its words are gone, because whoever reported it has deleted their account." else "Whoever made it has deleted it since, so there is nothing left to open.")
        return
    }
    PlainLine(if (entry.isReply) "It is in a private chat. You can read it, and nothing else said there, until you decide." else "This is private to whoever made it. You can open it until you decide.")
    report.reply?.let { WordsSection("The reply", it) }
    if (entry.hasFile) {
        ReportedFileView(entry, model)
    } else if (!entry.isReply) {
        PlainLine("This ${entry.thing} has no file that can be shown here. The words it was made from are below.")
    }
    report.prompt?.let { WordsSection(if (entry.isReply) "Answers" else "Made from", it) }
}

/** A reported file. It may be hard to look at, so nothing of it loads until someone asks, and nothing of it is kept on the phone. */
@Composable
private fun ReportedFileView(entry: Report.OfResult, model: ReportsModel) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val shape = RoundedCornerShape(Radius.Media.dp)
    var address by remember(entry.id) { mutableStateOf<String?>(null) }
    var opening by remember(entry.id) { mutableStateOf(false) }
    var failed by remember(entry.id) { mutableStateOf(false) }
    // A sample video may have only a still, so what is shown follows the file and not what was reported.
    val picture = entry.report.image != null
    val shown = address

    if (shown == null) {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            SecondaryButton(if (opening) "Opening…" else if (picture) "Show the ${entry.thing}" else "Play the ${entry.thing}") {
                if (opening) return@SecondaryButton
                opening = true
                failed = false
                scope.launch {
                    address = model.open(entry)
                    failed = address == null
                    opening = false
                }
            }
            if (failed) BasicText("It didn't open. Check your connection and try again.", style = TypeSize.Caption.style().copy(color = palette.destructive), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        }
    } else if (picture) {
        val context = LocalPlatformContext.current
        val request = remember(shown) { ImageRequest.Builder(context).data(absolute(shown)).diskCachePolicy(CachePolicy.DISABLED).memoryCachePolicy(CachePolicy.DISABLED).build() }
        AsyncImage(
            request,
            contentDescription = "The reported ${entry.thing}",
            contentScale = ContentScale.Fit,
            onError = { address = null; failed = true },
            modifier = Modifier.fillMaxWidth().heightIn(min = 160.dp, max = 420.dp).clip(shape).background(palette.muted).border(1.dp, palette.hairline, shape),
        )
    } else {
        VideoStage(shown, Modifier.fillMaxWidth().aspectRatio(if (entry.report.audio != null) 16f / 7f else 16f / 9f).clip(shape))
    }
}

@Composable
private fun WordsSection(title: String, words: String) = ConsoleSection(title) {
    BasicText(words, style = TypeSize.Lead.style().copy(color = LocalPalette.current.foreground), modifier = Modifier.fillMaxWidth().padding(16.dp))
}

@Composable
private fun PlainLine(words: String) = BasicText(words, style = TypeSize.Body.style().copy(color = LocalPalette.current.mutedForeground), modifier = Modifier.padding(horizontal = 4.dp))

/** Stands in for a row while the queue is on its way. */
private val REPORT_PLACEHOLDER = Report.OfCharacter(
    CharacterReport(
        id = "", characterSlug = "", characterName = "A character", author = "its-author", reason = ReportReason.Other,
        note = "What the person who reported it wrote.", createdAt = "2026-01-01T12:00:00Z", state = CharacterReportState.Open,
    ),
)
