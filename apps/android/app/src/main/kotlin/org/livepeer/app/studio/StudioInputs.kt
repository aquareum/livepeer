package org.livepeer.app.studio

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Collections
import androidx.compose.material.icons.rounded.Movie
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Upload
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import org.livepeer.app.account.Account
import org.livepeer.app.composer.ComposerSupport
import org.livepeer.app.composer.Grid
import org.livepeer.app.composer.Load
import org.livepeer.app.composer.Skeleton
import org.livepeer.app.design.LoadFailure
import org.livepeer.app.design.LocalPalette
import org.livepeer.app.design.MediaStill
import org.livepeer.app.design.SecondaryButton
import org.livepeer.app.design.Tray
import org.livepeer.app.design.pressable
import org.livepeer.app.design.style
import org.livepeer.app.generated.GenerationInputRole
import org.livepeer.app.generated.MediaItem
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Radius
import org.livepeer.app.generated.StudioSlot
import org.livepeer.app.generated.StudioSlotAccepts
import org.livepeer.app.generated.TypeSize
import kotlinx.coroutines.launch

/**
 * A mode's inputs: one tile for each slot the instance describes, in a row above the words. An empty tile
 * opens a tray to fill it from the phone's photos or from the library; a filled one shows what was chosen, and
 * can be emptied or replaced.
 */
@Composable
internal fun SlotRow(state: StudioState, studio: StudioModel, support: ComposerSupport, account: Account) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    val uploadError by support.uploadError.collectAsStateWithLifecycle()
    var picking by remember { mutableStateOf<Int?>(null) }
    // The slot the system picker was opened for: its answer comes after the tray has closed.
    var photosFor by remember { mutableStateOf<Int?>(null) }
    // The system's own picker: it runs outside the app, so no access to the photo library is asked for.
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { picked ->
        val index = photosFor
        photosFor = null
        if (picked != null && index != null) scope.launch { studio.fill(index) { support.upload(context, picked) } }
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            state.slots.forEachIndexed { index, slot ->
                SlotTile(slot, state.draft.inputs.getOrNull(index), sending = state.sending == index, enabled = state.sending == null, modifier = Modifier.weight(1f), open = {
                    scope.launch {
                        // A guest signs in here and carries on: the draft stays as it is.
                        if (!account.requireSignIn("Sign in to add ${slot.named}. Your draft stays here.")) return@launch
                        support.clearUploadError()
                        picking = index
                    }
                }, remove = { studio.setInput(index, null) })
            }
        }
        uploadError?.let { BasicText(it, style = TypeSize.Caption.style().copy(color = palette.destructive)) }
    }

    val index = picking
    val slot = index?.let { state.slots.getOrNull(it) }
    if (index != null && slot != null) {
        Tray("Add ${slot.named}", onDismiss = { picking = null }) { close ->
            InputTray(slot, support, chosen = state.draft.inputs.getOrNull(index), choose = { studio.setInput(index, it); close() }, photos = {
                photosFor = index
                close()
                val kinds = slot.accepts
                picker.launch(
                    PickVisualMediaRequest(
                        if (StudioSlotAccepts.Image in kinds && StudioSlotAccepts.Video in kinds) ActivityResultContracts.PickVisualMedia.ImageAndVideo
                        else if (StudioSlotAccepts.Video in kinds) ActivityResultContracts.PickVisualMedia.VideoOnly
                        else ActivityResultContracts.PickVisualMedia.ImageOnly,
                    ),
                )
            })
        }
    }
}

/** One slot: what it is for while it is empty, what fills it once something does. */
@Composable
private fun SlotTile(slot: StudioSlot, item: MediaItem?, sending: Boolean, enabled: Boolean, modifier: Modifier, open: () -> Unit, remove: () -> Unit) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(Radius.Media.dp)
    val dash = palette.input
    val says = if (sending) "Uploading ${slot.label.lowercase()}" else item?.let { "${slot.label}: ${it.title}. Double tap to replace." } ?: "Add ${slot.named}${if (slot.required) ", needed to generate" else ""}"
    Box(modifier.height(76.dp)) {
        Box(
            Modifier.fillMaxSize().clip(shape).background(palette.muted)
                .then(
                    if (item == null && !sending) Modifier.drawBehind {
                        drawRoundRect(dash, cornerRadius = CornerRadius(Radius.Media.dp.toPx()), style = Stroke(1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx()))))
                    } else Modifier.border(1.dp, palette.hairline, shape),
                )
                .pressable(enabled = enabled, onClick = open)
                .clearAndSetSemantics { contentDescription = says },
            contentAlignment = Alignment.Center,
        ) {
            when {
                sending -> CircularProgressIndicator(color = palette.foreground, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                item != null -> {
                    MediaStill(item.image, item.artwork, Modifier.fillMaxSize())
                    if (item.kind == MediaKind.Video) {
                        Box(Modifier.size(28.dp).background(Color.Black.copy(alpha = 0.45f), CircleShape), contentAlignment = Alignment.Center) {
                            Icon(Icons.Rounded.PlayArrow, contentDescription = null, tint = Color.White, modifier = Modifier.size(16.dp))
                        }
                    }
                }
                else -> Column(Modifier.padding(horizontal = 6.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    val icon = when {
                        slot.role == GenerationInputRole.Source && StudioSlotAccepts.Video in slot.accepts -> Icons.Rounded.Movie
                        slot.role == GenerationInputRole.Reference -> Icons.Rounded.Collections
                        else -> Icons.Rounded.AddPhotoAlternate
                    }
                    Icon(icon, contentDescription = null, tint = palette.mutedForeground, modifier = Modifier.size(18.dp))
                    BasicText(slot.label, style = TypeSize.Caption.style(FontWeight.Medium).copy(color = palette.mutedForeground), maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        if (item != null && !sending) {
            // A larger target than the mark.
            Box(Modifier.align(Alignment.TopEnd).size(40.dp).pressable(round = true, onClick = remove).semantics { contentDescription = "Remove ${slot.label.lowercase()}" }, contentAlignment = Alignment.Center) {
                Box(Modifier.size(22.dp).background(Color.Black.copy(alpha = 0.55f), CircleShape), contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.Close, contentDescription = null, tint = Color.White, modifier = Modifier.size(13.dp))
                }
            }
        }
    }
}

/**
 * Something to fill a slot with: a photo or video from the phone, which goes to the library first, or something
 * already there. Choosing closes the tray.
 */
@Composable
private fun InputTray(slot: StudioSlot, support: ComposerSupport, chosen: MediaItem?, choose: (MediaItem) -> Unit, photos: () -> Unit) {
    val palette = LocalPalette.current
    val library by support.library.collectAsStateWithLifecycle()
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { support.loadLibrary() }

    BasicText("A ${slot.wants} from your photos joins your library first, so you can use it again.", style = TypeSize.Body.style().copy(color = palette.mutedForeground))
    SecondaryButton("Upload from your photos", icon = Icons.Rounded.Upload, onClick = photos)
    BasicText("From your library", style = TypeSize.Caption.style(FontWeight.Medium).copy(color = palette.mutedForeground), modifier = Modifier.padding(top = 4.dp))
    when (val current = library) {
        Load.Idle, Load.Loading -> Skeleton(16f / 9f)
        Load.Failed -> LoadFailure("Your library didn't load.") { scope.launch { support.loadLibrary() } }
        is Load.Loaded -> {
            val items = current.value.filter(slot::takes)
            if (items.isEmpty()) {
                BasicText("No ${slot.wants}s in your library yet. Upload one, or make one in the studio.", style = TypeSize.Body.style().copy(color = palette.mutedForeground))
            } else {
                Grid(items, columns = 3) { item ->
                    val on = chosen?.id == item.id
                    val shape = RoundedCornerShape(Radius.Field.dp)
                    Box(
                        Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(shape).border(if (on) 2.dp else 1.dp, if (on) palette.foreground else palette.hairline, shape)
                            .pressable {
                                haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
                                choose(item)
                            }
                            .semantics { contentDescription = item.title; selected = on },
                    ) { MediaStill(item.image, item.artwork, Modifier.fillMaxSize()) }
                }
            }
        }
    }
}
