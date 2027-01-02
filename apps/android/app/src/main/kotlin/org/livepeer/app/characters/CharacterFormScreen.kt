package org.livepeer.app.characters

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.AccountBox
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Upload
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.Saver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import coil3.compose.AsyncImage
import org.livepeer.app.composer.ComposerSupport
import org.livepeer.app.composer.Grid
import org.livepeer.app.composer.Load
import org.livepeer.app.composer.Skeleton
import org.livepeer.app.design.LoadFailure
import org.livepeer.app.design.LocalPalette
import org.livepeer.app.design.MediaStill
import org.livepeer.app.design.SecondaryButton
import org.livepeer.app.design.Tray
import org.livepeer.app.design.absolute
import org.livepeer.app.design.pressable
import org.livepeer.app.design.style
import org.livepeer.app.generated.AccountSummary
import org.livepeer.app.generated.Character
import org.livepeer.app.generated.CharacterPicture
import org.livepeer.app.generated.MediaKind
import org.livepeer.app.generated.Radius
import org.livepeer.app.generated.TypeSize
import kotlinx.coroutines.launch

/** Keeps a draft across a rotation or the system photo picker taking the screen. */
private val DraftSaver = Saver<CharacterDraft, List<Any>>(
    save = { draft -> listOf(draft.name, draft.tagline, draft.description, draft.greeting, draft.reach.name, draft.look, draft.rights, draft.hadPictures) + draft.pictures.flatMap { listOf(it.id, it.url) } },
    restore = { saved ->
        val pictures = saved.drop(8).chunked(2).map { CharacterPicture(it[0] as String, it[1] as String) }
        CharacterDraft(saved[0] as String, saved[1] as String, saved[2] as String, saved[3] as String, CharacterReach.valueOf(saved[4] as String), saved[5] as String, pictures, saved[6] as Boolean, saved[7] as Boolean)
    },
)

/**
 * A character's pictures and words: a new one, or one of the person's own being changed. [sharing] is the workspace
 * it can be shared with, where there is one.
 */
@Composable
fun CharacterFormScreen(model: CharactersModel, support: ComposerSupport, sharing: AccountSummary?, editing: Character? = null, onClose: () -> Unit, saved: (Character) -> Unit) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    val context = LocalContext.current
    var draft by rememberSaveable(stateSaver = DraftSaver) { mutableStateOf(editing?.let(CharacterDraft::editing) ?: CharacterDraft()) }
    var saving by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var picking by remember { mutableStateOf<Int?>(null) }
    var sending by remember { mutableStateOf<Int?>(null) }
    // The slot the system picker was opened for: its answer comes after the tray has closed.
    var photosFor by rememberSaveable { mutableStateOf<Int?>(null) }
    val uploadError by support.uploadError.collectAsStateWithLifecycle()
    // The system's own picker: it runs outside the app, so no access to the photo library is asked for.
    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { picked ->
        val index = photosFor
        photosFor = null
        if (picked != null && index != null) scope.launch {
            sending = index
            val item = support.upload(context, picked, forCharacter = true)
            val url = item?.image
            if (item != null && url != null) draft = draft.set(CharacterPicture(item.id, url), index)
            sending = null
        }
    }
    DisposableEffect(Unit) { onDispose { support.clearUploadError() } }

    // Why Save is off when the words are all there: the pictures are at the top of a long form.
    val waiting = when {
        sending != null -> "You can save when the upload finishes."
        draft.asksRights && !draft.rights -> "Confirm above that you can use these pictures to save."
        else -> null
    }

    Column(Modifier.fillMaxSize().background(palette.background).windowInsetsPadding(WindowInsets.statusBars).imePadding()) {
        Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(48.dp).pressable(round = true, onClick = onClose).semantics { contentDescription = "Cancel" }, contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.Close, contentDescription = null, tint = palette.foreground, modifier = Modifier.size(22.dp))
            }
            BasicText(
                editing?.let { "Edit ${it.name}" } ?: "New character",
                style = TypeSize.Lead.style(FontWeight.SemiBold).copy(color = palette.foreground),
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f).padding(start = 4.dp).semantics { heading() },
            )
            val ready = draft.canSave && !saving && sending == null
            Box(
                Modifier.padding(end = 8.dp).heightIn(min = 40.dp).background(palette.primary.copy(alpha = if (ready) 1f else 0.4f), RoundedCornerShape(Radius.Field.dp)).pressable(enabled = ready) {
                    saving = true
                    error = null
                    scope.launch {
                        val result = if (editing != null) model.update(editing, draft) else model.create(draft)
                        saving = false
                        when (result) {
                            is CharacterSaved.Kept -> saved(result.character)
                            is CharacterSaved.Refused -> error = result.message
                        }
                    }
                }.padding(horizontal = 16.dp),
                contentAlignment = Alignment.Center,
            ) {
                BasicText(if (editing == null) "Create" else "Save", style = TypeSize.Body.style(FontWeight.SemiBold).copy(color = palette.primaryForeground), modifier = Modifier.alpha(if (saving) 0f else 1f))
                if (saving) CircularProgressIndicator(color = palette.primaryForeground, strokeWidth = 2.dp, modifier = Modifier.size(18.dp))
            }
        }

        Column(Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(16.dp), verticalArrangement = Arrangement.spacedBy(20.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                BasicText("Pictures", style = TypeSize.Body.style(FontWeight.Medium).copy(color = palette.mutedForeground), modifier = Modifier.padding(horizontal = 4.dp).semantics { heading() })
                val card = RoundedCornerShape(Radius.Field.dp)
                Column(Modifier.fillMaxWidth().background(palette.card, card).border(1.dp, palette.hairline, card).padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        repeat(CharacterDraft.MAX_PICTURES) { index ->
                            PictureTile(index, draft.pictures.getOrNull(index), sending = sending == index, enabled = sending == null, modifier = Modifier.weight(1f), open = {
                                support.clearUploadError()
                                // Only the first empty tile is open, so pictures stay in a row with no gaps.
                                picking = minOf(index, draft.pictures.size)
                            }, remove = { draft = draft.removePicture(index) })
                        }
                    }
                    if (draft.asksRights) {
                        Row(Modifier.fillMaxWidth().pressable { draft = draft.copy(rights = !draft.rights) }.semantics(mergeDescendants = true) {}, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                BasicText("I have the right to use these pictures", style = TypeSize.Lead.style().copy(color = palette.foreground))
                                BasicText("And anyone shown in them has agreed to it.", style = TypeSize.Caption.style().copy(color = palette.mutedForeground))
                            }
                            FormSwitch(draft.rights) { draft = draft.copy(rights = it) }
                        }
                    }
                    uploadError?.let { BasicText(it, style = TypeSize.Caption.style().copy(color = palette.destructive)) }
                }
                BasicText("Up to four. The first is their portrait. A photo you upload stays private to you, so a character shared with everyone here can only use pictures made here.", style = TypeSize.Caption.style().copy(color = palette.mutedForeground), modifier = Modifier.padding(horizontal = 4.dp))
            }
            Field("Name", draft.name, { draft = draft.copy(name = it.take(CharacterDraft.NAME)) }, "Mara")
            Field("One line about them", draft.tagline, { draft = draft.copy(tagline = it.take(CharacterDraft.TAGLINE)) }, "A film director who thinks in shots.", hint = "Shown under their name.")
            Field("How they look", draft.look, { draft = draft.copy(look = it.take(CharacterDraft.LOOK)) }, "A woman in her fifties with cropped silver hair and round glasses, in a charcoal work jacket.", hint = "Face, hair, build and what they wear. This is what's drawn each time you cast them.", lines = 3)
            Field("Who they are", draft.description, { draft = draft.copy(description = it.take(CharacterDraft.DESCRIPTION)) }, "How they move and speak, and what they care about", hint = "With no look written above, they are drawn from this.", lines = 5)
            Field("How they open", draft.greeting, { draft = draft.copy(greeting = it.take(CharacterDraft.GREETING)) }, "Tell me what the audience should feel in the last frame.", hint = "The first thing they say.", lines = 2)
            if (sharing != null) ReachChoice(sharing.name, draft.reach) { draft = draft.copy(reach = it) }
            else Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                val everyone = draft.reach == CharacterReach.Instance
                val share: (Boolean) -> Unit = { draft = draft.copy(reach = if (it) CharacterReach.Instance else CharacterReach.Me) }
                Row(Modifier.fillMaxWidth().background(palette.card, RoundedCornerShape(Radius.Field.dp)).border(1.dp, palette.hairline, RoundedCornerShape(Radius.Field.dp)).pressable { share(!everyone) }.padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    BasicText("Share with everyone here", style = TypeSize.Lead.style().copy(color = palette.foreground), modifier = Modifier.weight(1f))
                    FormSwitch(everyone, share)
                }
                BasicText("Off keeps the character private to you.", style = TypeSize.Caption.style().copy(color = palette.mutedForeground), modifier = Modifier.padding(horizontal = 4.dp))
            }
            val refused = error
            if (refused != null) BasicText(refused, style = TypeSize.Body.style().copy(color = palette.destructive))
            else if (draft.written && waiting != null) BasicText(waiting, style = TypeSize.Caption.style().copy(color = palette.mutedForeground), modifier = Modifier.padding(horizontal = 4.dp))
        }
    }

    picking?.let { index ->
        Tray(if (index == 0) "Add a portrait" else "Add a picture", onDismiss = { picking = null }) { close ->
            PictureTray(support, chosen = draft.pictures.getOrNull(index), choose = { draft = draft.set(it, index); close() }, photos = {
                photosFor = index
                close()
                picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
            })
        }
    }
}

/** In a workspace: who can use a character. One of three, each on its own line because they are sentences. */
@Composable
private fun ReachChoice(workspace: String, reach: CharacterReach, choose: (CharacterReach) -> Unit) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(Radius.Field.dp)
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        BasicText("Who can use them", style = TypeSize.Caption.style(FontWeight.Medium).copy(color = palette.mutedForeground), modifier = Modifier.padding(horizontal = 4.dp))
        Column(Modifier.fillMaxWidth().background(palette.card, shape).border(1.dp, palette.hairline, shape)) {
            for ((value, words) in listOf(CharacterReach.Me to "Only you", CharacterReach.Workspace to "Everyone in $workspace", CharacterReach.Instance to "Everyone on this service")) {
                val on = value == reach
                Row(Modifier.fillMaxWidth().heightIn(min = 52.dp).pressable { choose(value) }.semantics { selected = on; role = Role.RadioButton }.padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically) {
                    BasicText(words, style = TypeSize.Lead.style().copy(color = palette.foreground), modifier = Modifier.weight(1f))
                    if (on) Icon(Icons.Rounded.Check, contentDescription = null, tint = palette.foreground, modifier = Modifier.size(20.dp))
                }
            }
        }
    }
}

@Composable
private fun FormSwitch(on: Boolean, change: (Boolean) -> Unit) {
    val palette = LocalPalette.current
    Switch(on, onCheckedChange = change, colors = SwitchDefaults.colors(checkedTrackColor = palette.primary, checkedThumbColor = palette.primaryForeground, uncheckedTrackColor = palette.muted, uncheckedThumbColor = palette.mutedForeground, uncheckedBorderColor = palette.hairline))
}

/** One of a character's four pictures: what it is for while it is empty, the picture once there is one. */
@Composable
private fun PictureTile(index: Int, picture: CharacterPicture?, sending: Boolean, enabled: Boolean, modifier: Modifier, open: () -> Unit, remove: () -> Unit) {
    val palette = LocalPalette.current
    val shape = RoundedCornerShape(Radius.Media.dp)
    val dash = palette.input
    val label = if (index == 0) "Portrait" else "Picture"
    val says = if (sending) "Uploading ${label.lowercase()}" else if (picture == null) "Add a ${label.lowercase()}" else "$label ${index + 1}. Double tap to replace."
    Box(modifier.height(76.dp)) {
        Box(
            Modifier.fillMaxSize().clip(shape).background(palette.muted)
                .then(
                    if (picture == null && !sending) Modifier.drawBehind {
                        drawRoundRect(dash, cornerRadius = CornerRadius(Radius.Media.dp.toPx()), style = Stroke(1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(5.dp.toPx(), 4.dp.toPx()))))
                    } else Modifier.border(1.dp, palette.hairline, shape),
                )
                .pressable(enabled = enabled, onClick = open)
                .clearAndSetSemantics { contentDescription = says },
            contentAlignment = Alignment.Center,
        ) {
            when {
                sending -> CircularProgressIndicator(color = palette.foreground, strokeWidth = 2.dp, modifier = Modifier.size(20.dp))
                // Cropped to the tile, so a wide photo is the same size as an empty one.
                picture != null -> AsyncImage(model = absolute(picture.url), contentDescription = null, contentScale = ContentScale.Crop, modifier = Modifier.fillMaxSize())
                else -> Column(Modifier.padding(horizontal = 6.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(5.dp)) {
                    Icon(if (index == 0) Icons.Rounded.AccountBox else Icons.Rounded.AddPhotoAlternate, contentDescription = null, tint = palette.mutedForeground, modifier = Modifier.size(18.dp))
                    BasicText(label, style = TypeSize.Caption.style(FontWeight.Medium).copy(color = palette.mutedForeground), maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        }
        if (picture != null && enabled) {
            // A larger target than the mark.
            Box(Modifier.align(Alignment.TopEnd).size(40.dp).pressable(round = true, onClick = remove).semantics { contentDescription = "Remove ${label.lowercase()} ${index + 1}" }, contentAlignment = Alignment.Center) {
                Box(Modifier.size(22.dp).background(Color.Black.copy(alpha = 0.55f), CircleShape), contentAlignment = Alignment.Center) {
                    Icon(Icons.Rounded.Close, contentDescription = null, tint = Color.White, modifier = Modifier.size(13.dp))
                }
            }
        }
    }
}

/**
 * A picture for a character: a photo from the phone, which is kept with the character, or a picture already
 * in the library. Choosing closes the tray.
 */
@Composable
private fun PictureTray(support: ComposerSupport, chosen: CharacterPicture?, choose: (CharacterPicture) -> Unit, photos: () -> Unit) {
    val palette = LocalPalette.current
    val library by support.library.collectAsStateWithLifecycle()
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    LaunchedEffect(Unit) { support.loadLibrary() }

    BasicText("A photo from your phone is kept with the character, not in your library, and stays private to you.", style = TypeSize.Body.style().copy(color = palette.mutedForeground))
    SecondaryButton("Upload from your photos", icon = Icons.Rounded.Upload, onClick = photos)
    BasicText("From your library", style = TypeSize.Caption.style(FontWeight.Medium).copy(color = palette.mutedForeground), modifier = Modifier.padding(top = 4.dp))
    when (val current = library) {
        Load.Idle, Load.Loading -> Skeleton(16f / 9f)
        Load.Failed -> LoadFailure("Your library didn't load.") { scope.launch { support.loadLibrary() } }
        is Load.Loaded -> {
            val items = current.value.filter { it.kind == MediaKind.Image && it.image != null }
            if (items.isEmpty()) {
                BasicText("No pictures in your library yet. Upload one, or make one in Create.", style = TypeSize.Body.style().copy(color = palette.mutedForeground))
            } else {
                Grid(items, columns = 3) { item ->
                    val on = chosen?.id == item.id
                    val shape = RoundedCornerShape(Radius.Field.dp)
                    Box(
                        Modifier.fillMaxWidth().aspectRatio(16f / 9f).clip(shape).border(if (on) 2.dp else 1.dp, if (on) palette.foreground else palette.hairline, shape)
                            .pressable {
                                haptics.performHapticFeedback(HapticFeedbackType.SegmentTick)
                                item.image?.let { choose(CharacterPicture(item.id, it)) }
                            }
                            .semantics { contentDescription = item.title; selected = on },
                    ) { MediaStill(item.image, item.artwork, Modifier.fillMaxSize()) }
                }
            }
        }
    }
}

@Composable
private fun Field(label: String, value: String, onChange: (String) -> Unit, placeholder: String, hint: String? = null, lines: Int = 1) {
    val palette = LocalPalette.current
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        // The field carries the label for screen readers, so it isn't read twice.
        BasicText(label, style = TypeSize.Body.style(FontWeight.Medium).copy(color = palette.mutedForeground), modifier = Modifier.padding(horizontal = 4.dp).clearAndSetSemantics {})
        BasicTextField(
            value = value,
            onValueChange = onChange,
            singleLine = lines == 1,
            minLines = lines,
            textStyle = TypeSize.Lead.style().copy(color = palette.foreground),
            cursorBrush = SolidColor(palette.foreground),
            modifier = Modifier.fillMaxWidth().semantics { contentDescription = label },
            decorationBox = { field ->
                val shape = RoundedCornerShape(Radius.Field.dp)
                Box(Modifier.fillMaxWidth().background(palette.card, shape).border(1.dp, palette.hairline, shape).padding(horizontal = 14.dp, vertical = 12.dp)) {
                    if (value.isEmpty()) BasicText(placeholder, style = TypeSize.Lead.style().copy(color = palette.subtleForeground))
                    field()
                }
            },
        )
        if (hint != null) BasicText(hint, style = TypeSize.Caption.style().copy(color = palette.mutedForeground), modifier = Modifier.padding(horizontal = 4.dp))
    }
}
