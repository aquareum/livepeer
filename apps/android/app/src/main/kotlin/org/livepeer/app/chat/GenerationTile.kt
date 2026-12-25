package org.livepeer.app.chat

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Download
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.Refresh
import android.widget.Toast
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.ColorMatrix
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.livepeer.app.LivepeerApplication
import org.livepeer.app.design.LocalPalette
import org.livepeer.app.design.MediaStill
import org.livepeer.app.design.PlayButton
import org.livepeer.app.design.Tray
import org.livepeer.app.design.VideoStage
import org.livepeer.app.design.saveToPhotos
import org.livepeer.app.design.aspectRatio
import org.livepeer.app.design.breathing
import org.livepeer.app.design.pressable
import org.livepeer.app.design.style
import org.livepeer.app.generated.Generation
import org.livepeer.app.generated.GenerationFailureCode
import org.livepeer.app.generated.GenerationState
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Radius
import org.livepeer.app.generated.TypeSize
import org.livepeer.app.reporting.LocalResultReporting
import org.livepeer.app.reporting.ResultReportForm
import org.livepeer.app.reporting.ResultReporting
import org.livepeer.app.studio.inputStill
import java.time.Duration
import java.time.Instant
import java.time.OffsetDateTime
import kotlin.math.roundToInt

/** Still waiting or being made: the only states worth asking the instance about again. */
val Generation.inFlight: Boolean get() = state == GenerationState.Queued || state == GenerationState.Running

/** Whether making it again could help. Out of credits and a paused account need something else first. */
val Generation.canRetry: Boolean
    get() = state == GenerationState.Failed && failure?.code != GenerationFailureCode.InsufficientCredits && failure?.code != GenerationFailureCode.AccountPaused

/**
 * What a tile says while its job is in flight. Nothing here is made up: the instance says which state it is
 * in, the phone counts the time, and a percentage shows only if whoever runs the job reports one.
 */
data class TileStatus(
    /** "Waiting" or "Making it". */
    val label: String,
    /** The time so far as m:ss, or the percentage when there is one. Null before the job has been read. */
    val reading: String? = null,
    /** The line under it: how long it usually takes, or that cancelling is free. */
    val note: String? = null,
) {
    companion object {
        /** Null once the job has ended. */
        fun of(generation: Generation?, now: Instant, cancellable: Boolean): TileStatus? {
            if (generation == null) return TileStatus("Waiting")
            if (!generation.inFlight) return null
            val reading = generation.progress?.let { "${(it * 100).roundToInt()}%" } ?: clock(elapsed(generation.createdAt, now))
            if (generation.state == GenerationState.Queued) return TileStatus("Waiting", reading, if (cancellable) "Cancelling now costs nothing." else null)
            val typical = generation.typicalSeconds?.roundToInt()
            return TileStatus("Making it", reading, typical?.let { "About $it ${if (it == 1) "second" else "seconds"}. It can’t be stopped now." })
        }

        /** Whole seconds since the instance took the request, counted on this phone. Never negative, whatever the clocks say. */
        fun elapsed(since: String, now: Instant): Long =
            runCatching { OffsetDateTime.parse(since).toInstant() }.getOrNull()?.let { Duration.between(it, now).seconds.coerceAtLeast(0) } ?: 0

        fun clock(seconds: Long): String = "${seconds / 60}:${(seconds % 60).toString().padStart(2, '0')}"
    }
}

/**
 * What a screen reader says for a tile. A video is a shot; a picture and a piece of audio are called what they
 * are, since the agent makes those too. Before the job has been read, nobody knows which. A percentage is said
 * only when there is one.
 */
fun tileLabel(generation: Generation?): String {
    if (generation == null) return "Waiting"
    val (name, this_) = when (generation.request.kind) {
        MediaKind.Image -> "Picture" to "This picture"
        MediaKind.Audio -> "Audio" to "This audio"
        else -> "Shot" to "This shot"
    }
    return when (generation.state) {
        GenerationState.Succeeded -> "$name: ${generation.request.prompt}"
        GenerationState.Failed -> "$this_ didn’t finish" + generation.failure?.let { ". ${it.message}" }.orEmpty()
        GenerationState.Queued -> "$name, waiting"
        else -> "$name, being made" + generation.progress?.let { ", ${(it * 100).roundToInt()} percent" }.orEmpty()
    }
}

/**
 * A result is one tile from request to finish: present from the start, soft and breathing while it waits and
 * is made, then the same tile sharpens. Finishing is marked once, with a green ring and a tap. One that
 * didn't finish says why, in the instance's words.
 *
 * [generation] is null until the first read of the job. Without [cancel] a waiting tile has no Cancel;
 * without [retry] a failed one only says why. A finished one can be reported by whoever is signed in.
 */
@Composable
fun GenerationTile(generation: Generation?, aspect: String, cancel: ((Generation) -> Unit)? = null, retry: ((Generation) -> Unit)? = null) {
    val palette = LocalPalette.current
    val haptics = LocalHapticFeedback.current
    val shape = RoundedCornerShape(Radius.Media.dp)
    val rendering = generation?.inFlight ?: true
    val failed = generation?.state == GenerationState.Failed
    val cancellable = cancel != null && generation?.state == GenerationState.Queued
    val retryable = retry != null && generation?.canRetry == true
    val ring = remember { Animatable(0f) }
    var seen by remember { mutableStateOf(generation?.state) }
    val done = generation?.state == GenerationState.Succeeded
    // A finished video this instance keeps, and so can play.
    val video = if (done) generation?.video else null
    // What Save puts in the person's photos: the picture, or the video.
    val file = if (done) generation?.image ?: generation?.video else null
    var playing by remember(generation?.id) { mutableStateOf(false) }
    var saving by remember(generation?.id) { mutableStateOf(false) }
    var saved by remember(generation?.id) { mutableStateOf(false) }
    // Kept in the library, a finished one can be reported.
    val reporting = LocalResultReporting.current
    val mediaId = if (done) generation?.mediaId else null
    var reportOpen by rememberSaveable(generation?.id) { mutableStateOf(false) }
    val context = LocalContext.current
    val scope = rememberCoroutineScope()

    LaunchedEffect(generation?.state) {
        val before = seen
        seen = generation?.state
        if (generation?.state == GenerationState.Succeeded && (before == GenerationState.Queued || before == GenerationState.Running)) {
            haptics.performHapticFeedback(HapticFeedbackType.Confirm)
            ring.snapTo(1f)
            ring.animateTo(0f, tween(1400))
        }
    }

    val description = tileLabel(generation)
    Box(Modifier.fillMaxWidth()) {
        Box(
            Modifier.fillMaxWidth().clip(shape).background(palette.card).border(1.dp, palette.hairline, shape).border(2.dp, palette.brand.copy(alpha = ring.value), shape)
                .clearAndSetSemantics { contentDescription = description },
        ) {
            // The shape that was asked for. Words too tall for it, at the largest text sizes, make the tile taller.
            Spacer(Modifier.fillMaxWidth().aspectRatio(aspectRatio(aspect)))
            if (generation == null) {
                Box(Modifier.matchParentSize().breathing().background(palette.secondary))
            } else {
                // Made from an input, it shows that: the source it changes, or the frame it starts from.
                // A finished video shows its own opening frame.
                MediaStill(
                    generation.image ?: if (generation.video == null) generation.inputStill else null,
                    generation.artwork,
                    video = generation.video,
                    modifier = Modifier.matchParentSize().breathing(rendering).blur(if (rendering) 18.dp else 0.dp).graphicsLayer {
                        alpha = if (failed) 0.2f else 1f
                        colorFilter = if (failed) ColorFilter.colorMatrix(ColorMatrix().apply { setToSaturation(0f) }) else null
                    },
                )
            }
            when {
                // Not footage any more: the reason is set in the page's own ink, so it reads in both themes.
                failed -> BasicText(
                    generation?.failure?.message ?: "Didn’t finish",
                    style = TypeSize.Caption.style(FontWeight.Medium).copy(color = palette.foreground, textAlign = TextAlign.Center),
                    // Room for Try again under the words, when it is offered.
                    modifier = Modifier.align(Alignment.Center).padding(start = 14.dp, end = 14.dp, top = 8.dp, bottom = if (retryable) 50.dp else 8.dp),
                )
                rendering -> Progress(generation, cancellable)
                // The player's own controls have the foot of the tile.
                playing -> Unit
                else -> generation?.request?.durationSeconds?.let {
                    BasicText(
                        "${it.toInt()}s",
                        style = TypeSize.Caption.style(mono = true).copy(color = Color.White),
                        modifier = Modifier.align(Alignment.BottomStart).padding(10.dp).background(Color.Black.copy(alpha = 0.45f), CircleShape).padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }
        }
        // The controls sit over the tile and are read on their own, after it.
        if (cancellable) CancelButton(Modifier.align(Alignment.TopEnd)) { cancel(generation) }
        if (retryable) RetryButton(Modifier.align(Alignment.BottomCenter)) { retry(generation) }
        if (video != null) {
            if (playing) VideoStage(video, Modifier.matchParentSize().clip(shape)) { playing = false }
            else PlayButton(Modifier.align(Alignment.Center)) { playing = true }
        }
        // Clear of the player's own controls while a video plays.
        if (generation != null && !playing) {
            Row(Modifier.align(Alignment.TopEnd)) {
                if (reporting != null && mediaId != null) TileButton(Icons.Rounded.Flag, ResultReporting.title(generation.request.kind)) { reportOpen = true }
                if (file != null) {
                    TileButton(if (saved) Icons.Rounded.Check else Icons.Rounded.Download, if (saved) "Saved to your photos" else "Save to your photos", busy = saving) {
                        saving = true
                        scope.launch {
                            val http = (context.applicationContext as LivepeerApplication).container.http
                            saved = saveToPhotos(context.applicationContext, http, file, video = generation.image == null)
                            saving = false
                            if (saved) haptics.performHapticFeedback(HapticFeedbackType.Confirm)
                            Toast.makeText(context, if (saved) "Saved to your photos" else "That didn’t save. Check your connection and try again.", Toast.LENGTH_SHORT).show()
                        }
                    }
                }
            }
        }
    }
    if (reportOpen && reporting != null && mediaId != null && generation != null) {
        Tray(ResultReporting.title(generation.request.kind), onDismiss = { reportOpen = false }) { close -> ResultReportForm(reporting, mediaId, generation.request.kind, close) }
    }
}

/** A small round control over a finished tile. It spins while [busy]. */
@Composable
private fun TileButton(icon: ImageVector, label: String, busy: Boolean = false, onClick: () -> Unit) {
    Box(
        Modifier.size(48.dp).pressable(round = true, enabled = !busy, onClick = onClick).semantics { contentDescription = label },
        contentAlignment = Alignment.Center,
    ) {
        Box(Modifier.size(32.dp).background(Color.Black.copy(alpha = 0.45f), CircleShape), contentAlignment = Alignment.Center) {
            if (busy) CircularProgressIndicator(color = Color.White, strokeWidth = 2.dp, modifier = Modifier.size(14.dp))
            else Icon(icon, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
        }
    }
}

/** Where the job is and how long it has been, over a shade: the picture under it is soft and may be pale. */
@Composable
private fun BoxScope.Progress(generation: Generation?, cancellable: Boolean) {
    val now by produceState(Instant.now()) {
        while (true) {
            delay(1000)
            value = Instant.now()
        }
    }
    val status = TileStatus.of(generation, now, cancellable) ?: return
    Column(
        Modifier.align(Alignment.BottomStart).fillMaxWidth()
            .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.6f))))
            .padding(start = 12.dp, end = 12.dp, top = 28.dp, bottom = 10.dp),
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            BasicText(status.label, style = TypeSize.Caption.style(FontWeight.Medium).copy(color = Color.White), modifier = Modifier.weight(1f).alignByBaseline())
            status.reading?.let { BasicText(it, style = TypeSize.Caption.style(mono = true).copy(color = Color.White.copy(alpha = 0.85f)), maxLines = 1, modifier = Modifier.alignByBaseline()) }
        }
        status.note?.let { BasicText(it, style = TypeSize.Caption.style().copy(color = Color.White.copy(alpha = 0.75f))) }
    }
}

@Composable
private fun CancelButton(modifier: Modifier, onClick: () -> Unit) {
    Box(modifier.size(48.dp).pressable(round = true, label = "Cancel at no cost", onClick = onClick).semantics { contentDescription = "Cancel" }, contentAlignment = Alignment.Center) {
        Box(Modifier.size(32.dp).background(Color.Black.copy(alpha = 0.45f), CircleShape), contentAlignment = Alignment.Center) {
            Icon(Icons.Rounded.Close, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
private fun RetryButton(modifier: Modifier, onClick: () -> Unit) {
    val palette = LocalPalette.current
    Box(modifier.heightIn(min = 48.dp).pressable(onClick = onClick), contentAlignment = Alignment.Center) {
        Row(
            Modifier.heightIn(min = 32.dp).background(palette.card, CircleShape).border(1.dp, palette.border, CircleShape).padding(horizontal = 12.dp, vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(Icons.Rounded.Refresh, contentDescription = null, tint = palette.foreground, modifier = Modifier.size(14.dp))
            BasicText("Try again", style = TypeSize.Caption.style(FontWeight.Medium).copy(color = palette.foreground))
        }
    }
}
