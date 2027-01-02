package org.livepeer.app.library

import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.rounded.AutoAwesomeMosaic
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.GraphicEq
import androidx.compose.material.icons.rounded.Group
import androidx.compose.material.icons.rounded.GridView
import androidx.compose.material.icons.rounded.Image
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SearchOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import org.livepeer.app.account.Segmented
import org.livepeer.app.account.sharing
import org.livepeer.app.chat.LocalOpenInStudio
import org.livepeer.app.design.Chip
import org.livepeer.app.design.LoadFailure
import org.livepeer.app.design.LocalPalette
import org.livepeer.app.design.MediaStill
import org.livepeer.app.design.PlayButton
import org.livepeer.app.design.VideoStage
import org.livepeer.app.design.PrimaryButton
import org.livepeer.app.design.SecondaryButton
import org.livepeer.app.design.Tray
import org.livepeer.app.design.aspectRatio
import org.livepeer.app.design.breathing
import org.livepeer.app.design.pressable
import org.livepeer.app.design.style
import org.livepeer.app.generated.AccountSummary
import org.livepeer.app.generated.AccountSummaryKind
import org.livepeer.app.generated.Conversation
import org.livepeer.app.generated.MediaItem
import org.livepeer.app.generated.MediaItemSource
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Radius
import org.livepeer.app.generated.TypeSize
import org.livepeer.app.reporting.LocalResultReporting
import org.livepeer.app.reporting.ResultReportForm
import org.livepeer.app.reporting.ResultReporting
import org.livepeer.app.shell.EmptyState
import org.livepeer.app.shell.SignedOutState
import org.livepeer.app.shell.TabPage
import kotlinx.coroutines.launch

private val KINDS = listOf<Pair<MediaKind?, String>>(null to "All", MediaKind.Video to "Video", MediaKind.Image to "Image", MediaKind.Audio to "Audio")

private fun ratio(item: MediaItem): Float = if (item.kind == MediaKind.Audio) 16f / 7f else aspectRatio(item.aspect.value)

/** Everything the person has made or added, newest first, searchable by what is in it. A guest sees what the library is for. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun LibraryScreen(model: LibraryViewModel, account: AccountSummary?, signIn: () -> Unit, accountButton: @Composable () -> Unit, openConversation: (Conversation) -> Unit) {
    val palette = LocalPalette.current
    val state by model.state.collectAsStateWithLifecycle()
    val scope = rememberCoroutineScope()
    var refreshing by remember { mutableStateOf(false) }
    var selected by rememberSaveable { mutableStateOf<String?>(null) }
    // The item's tray turns to its report in place, and closes from there.
    var reportOpen by rememberSaveable { mutableStateOf(false) }
    val reporting = LocalResultReporting.current
    // The workspace, where what someone makes is theirs until they share it with the others in it.
    val sharing = account?.sharing
    val workspace = account?.takeIf { it.kind == AccountSummaryKind.Workspace }
    val shown = state.shown(inParts = sharing != null)

    TabPage("Library", accountButton) {
        if (!state.signedIn) {
            SignedOutState(Icons.Rounded.GridView, "Your library", "Everything you make is kept here, searchable by what's in it. Sign in to see yours.", signIn)
            return@TabPage
        }
        BasicTextField(
            value = state.query,
            onValueChange = model::setQuery,
            singleLine = true,
            textStyle = TypeSize.Lead.style().copy(color = palette.foreground),
            cursorBrush = SolidColor(palette.foreground),
            modifier = Modifier.fillMaxWidth().padding(horizontal = 16.dp).semantics { contentDescription = "Search your library by what's in it" },
            decorationBox = { field ->
                Row(Modifier.fillMaxWidth().heightIn(min = 48.dp).background(palette.card, CircleShape).border(1.dp, palette.hairline, CircleShape).padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Icon(Icons.Rounded.Search, contentDescription = null, tint = palette.mutedForeground, modifier = Modifier.size(20.dp))
                    Box { if (state.query.isEmpty()) BasicText("A runner at night, neon, harbour…", style = TypeSize.Lead.style().copy(color = palette.subtleForeground), maxLines = 1); field() }
                }
            },
        )
        if (sharing != null) {
            Box(Modifier.padding(start = 16.dp, end = 16.dp, top = 12.dp)) { Segmented(LibraryPart.entries.map { it to it.name }, state.part, model::setPart) }
        }
        LazyRow(Modifier.padding(top = 12.dp), contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(KINDS, key = { it.second }) { (kind, label) -> Chip(label, selected = state.kind == kind) { model.setKind(kind) } }
        }
        state.actionError?.let { BasicText(it, style = TypeSize.Caption.style().copy(color = palette.destructive), modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp)) }

        Box(Modifier.weight(1f).padding(top = 12.dp)) {
            when {
                state.loading -> Skeleton()
                state.failed -> LoadFailure("Your library didn't load. Check your connection and try again.", Modifier.fillMaxSize()) { model.retry() }
                shown.isEmpty() && state.filtered -> EmptyState(Icons.Rounded.SearchOff, "Nothing matches", "Try describing what's on screen: a place, an action, a colour, a time of day.")
                shown.isEmpty() && sharing != null ->
                    if (state.part == LibraryPart.Shared) EmptyState(Icons.Rounded.Group, "Nothing shared yet", "Open something of yours and press Share to show it to everyone in ${sharing.name}.")
                    else EmptyState(Icons.Rounded.AutoAwesomeMosaic, "Nothing private yet", "What you make in ${sharing.name} starts here. Only you see it until you share it.")
                shown.isEmpty() -> EmptyState(
                    Icons.Rounded.AutoAwesomeMosaic,
                    workspace?.let { "${it.name}'s library is empty" } ?: "Your library is empty",
                    if (workspace == null || workspace.paidBy != null) "Shots you make on Home or in Create are saved here." else "Shots anyone here makes on Home or in Create are saved here, for everyone in the workspace.",
                )
                else -> PullToRefreshBox(refreshing, onRefresh = { scope.launch { refreshing = true; model.refresh(); refreshing = false } }) {
                    LazyVerticalStaggeredGrid(
                        StaggeredGridCells.Fixed(2),
                        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 16.dp),
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                        verticalItemSpacing = 10.dp,
                        modifier = Modifier.alpha(if (state.searching) 0.6f else 1f),
                    ) {
                        items(shown, key = { it.id }) { item -> Tile(item, maker = if (sharing == null || state.part != LibraryPart.Shared) null else if (item.mine == true) "You" else item.madeBy) { selected = item.id } }
                    }
                }
            }
        }
    }

    state.items.firstOrNull { it.id == selected }?.let { item ->
        Tray(if (reportOpen) ResultReporting.title(item.kind) else item.title, onDismiss = { selected = null; reportOpen = false }) { close ->
            if (reportOpen && reporting != null) ResultReportForm(reporting, item.id, item.kind, close)
            // What someone added themselves wasn't made here, so it can't be reported.
            else ItemTray(item, model, sharing != null, close, openConversation, report = if (reporting != null && item.source != MediaItemSource.Upload) ({ reportOpen = true }) else null)
        }
    }
}

/** [maker] is who shared it, where the library says so. */
@Composable
private fun Tile(item: MediaItem, maker: String?, open: () -> Unit) {
    val shape = RoundedCornerShape(Radius.Media.dp)
    val palette = LocalPalette.current
    Box(Modifier.fillMaxWidth().aspectRatio(ratio(item)).clip(shape).border(1.dp, palette.hairline, shape).pressable(label = "Show what's in it", onClick = open).clearAndSetSemantics { contentDescription = "${item.title}, ${item.kind.value}${maker?.let { ", $it" }.orEmpty()}" }) {
        MediaStill(item.image, item.artwork, Modifier.fillMaxSize(), video = item.video)
        Box(Modifier.fillMaxSize().background(Brush.verticalGradient(0.45f to Color.Transparent, 1f to Color.Black.copy(alpha = 0.65f))))
        Row(Modifier.padding(8.dp).background(Color.Black.copy(alpha = 0.45f), CircleShape).padding(horizontal = 8.dp, vertical = 3.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Icon(when (item.kind) { MediaKind.Image -> Icons.Rounded.Image; MediaKind.Audio -> Icons.Rounded.GraphicEq; else -> Icons.Rounded.PlayArrow }, contentDescription = null, tint = Color.White, modifier = Modifier.size(11.dp))
            BasicText(item.durationSeconds?.let { "${it.toInt()}s" } ?: item.kind.value, style = TypeSize.Caption.style(mono = true).copy(color = Color.White))
        }
        Column(Modifier.align(Alignment.BottomStart).padding(10.dp)) {
            BasicText(item.title, style = TypeSize.Body.style(FontWeight.Medium).copy(color = Color.White), maxLines = if (maker != null || LocalDensity.current.fontScale > 1.3f) 1 else 2, overflow = TextOverflow.Ellipsis)
            if (maker != null) BasicText(maker, style = TypeSize.Caption.style().copy(color = Color.White.copy(alpha = 0.7f)), maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** One item: what is in it, and what can be done with it. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun ItemTray(item: MediaItem, model: LibraryViewModel, sharing: Boolean, close: () -> Unit, openConversation: (Conversation) -> Unit, report: (() -> Unit)?) {
    val palette = LocalPalette.current
    val openInStudio = LocalOpenInStudio.current
    val scope = rememberCoroutineScope()
    val state by model.state.collectAsStateWithLifecycle()
    var asking by remember { mutableStateOf(false) }
    var passing by remember { mutableStateOf(false) }
    var confirming by remember { mutableStateOf(false) }
    val shape = RoundedCornerShape(Radius.Media.dp)

    var playing by remember(item.id) { mutableStateOf(false) }
    Box(Modifier.fillMaxWidth().aspectRatio(if (item.kind == MediaKind.Audio) 16f / 7f else 16f / 9f).clip(shape).border(1.dp, palette.hairline, shape)) {
        MediaStill(item.image, item.artwork, Modifier.fillMaxSize(), video = item.video)
        item.video?.let { video ->
            if (playing) VideoStage(video, Modifier.fillMaxSize()) { playing = false }
            else PlayButton(Modifier.align(Alignment.Center)) { playing = true }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        BasicText("What's in it", style = TypeSize.Caption.style(FontWeight.Medium).copy(color = palette.subtleForeground))
        BasicText(item.description, style = TypeSize.Body.style().copy(color = palette.foreground))
        if (item.tags.isNotEmpty()) {
            FlowRow(Modifier.padding(top = 4.dp), horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                for (tag in item.tags) BasicText(tag, style = TypeSize.Caption.style().copy(color = palette.mutedForeground), modifier = Modifier.background(palette.secondary, CircleShape).padding(horizontal = 8.dp, vertical = 4.dp))
            }
        }
        // In a workspace's library, who made it.
        item.madeBy?.let { BasicText("${if (item.source == MediaItemSource.Upload) "Added" else "Made"} by $it", style = TypeSize.Caption.style().copy(color = palette.mutedForeground), modifier = Modifier.padding(top = 4.dp)) }
    }
    PrimaryButton("Open in Create") {
        close()
        openInStudio(item.kind, LibraryViewModel.studioPrompt(item))
    }
    if (sharing && item.mine == true) {
        SecondaryButton(if (item.shared == true) "Stop sharing" else "Share", Icons.Rounded.Group, enabled = !passing) {
            passing = true
            scope.launch {
                model.share(item)
                passing = false
            }
        }
    }
    state.actionError?.let { BasicText(it, style = TypeSize.Caption.style().copy(color = palette.destructive)) }
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.weight(1f)) {
            SecondaryButton(if (asking) "Starting…" else "Ask about it", Icons.AutoMirrored.Rounded.Chat, enabled = !asking) {
                asking = true
                scope.launch {
                    val conversation = model.ask(item)
                    asking = false
                    if (conversation != null) {
                        close()
                        openConversation(conversation)
                    }
                }
            }
        }
        if (report != null) SquareButton(Icons.Rounded.Flag, ResultReporting.title(item.kind), palette.foreground, report)
        // What someone else shared is theirs to delete.
        if (!sharing || item.mine == true) SquareButton(Icons.Rounded.Delete, "Delete", palette.destructive) { confirming = true }
    }
    if (confirming) {
        AlertDialog(
            onDismissRequest = { confirming = false },
            title = { Text("Delete this from your library?") },
            text = { Text(if (sharing && item.shared == true) "It goes for everyone you shared it with, and can't be brought back." else "It can't be brought back.") },
            confirmButton = { TextButton({ confirming = false; close(); model.delete(item) }) { Text("Delete", color = palette.destructive) } },
            dismissButton = { TextButton({ confirming = false }) { Text("Keep it", color = palette.foreground) } },
            containerColor = palette.popover,
            titleContentColor = palette.foreground,
            textContentColor = palette.mutedForeground,
        )
    }
}

/** A lesser action beside a full-width one, as an icon. */
@Composable
private fun SquareButton(icon: ImageVector, label: String, tint: Color, onClick: () -> Unit) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(Radius.Field.dp)
    Box(Modifier.size(52.dp).background(palette.card, shape).border(1.dp, palette.hairline, shape).pressable(label = label, onClick = onClick).semantics { contentDescription = label }, contentAlignment = Alignment.Center) {
        Icon(icon, contentDescription = null, tint = tint)
    }
}

/** The grid's shape while it loads. */
@Composable
private fun Skeleton() {
    val palette = LocalPalette.current
    Row(Modifier.padding(horizontal = 16.dp).breathing(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        for (column in 0..1) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                for (row in 0..2) Box(Modifier.fillMaxWidth().aspectRatio(if ((row + column) % 2 == 0) 16f / 9f else 1f).background(palette.card, RoundedCornerShape(Radius.Media.dp)))
            }
        }
    }
}
