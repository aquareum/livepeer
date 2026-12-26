package org.livepeer.app.reporting

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.RadioButtonChecked
import androidx.compose.material.icons.rounded.RadioButtonUnchecked
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import org.livepeer.app.design.LocalPalette
import org.livepeer.app.design.PrimaryButton
import org.livepeer.app.design.pressable
import org.livepeer.app.design.style
import org.livepeer.app.generated.Radius
import org.livepeer.app.generated.ReportReason
import org.livepeer.app.generated.TypeSize
import kotlinx.coroutines.launch

/** What a report that never arrived says. */
const val REPORT_DIDNT_SEND = "That didn't send. Check your connection and try again."

/**
 * Why someone is reporting something, and anything they want to add: the same for a character and for a result.
 * It sits in a tray. [note] is said before anything is sent and [thanks] once it has been. [send] answers null once
 * the instance has the report, or what the person is told instead.
 */
@Composable
fun ReportForm(thanks: String, send: suspend (ReportReason, String) -> String?, close: () -> Unit, note: String? = null) {
    val palette = LocalPalette.current
    val scope = rememberCoroutineScope()
    var reason by rememberSaveable { mutableStateOf<ReportReason?>(null) }
    var words by rememberSaveable { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var sent by rememberSaveable { mutableStateOf(false) }
    var failure by remember { mutableStateOf<String?>(null) }

    if (sent) {
        BasicText(thanks, style = TypeSize.Body.style().copy(color = palette.foreground), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite })
        PrimaryButton("Done", onClick = close)
        return
    }
    if (note != null) BasicText(note, style = TypeSize.Body.style().copy(color = palette.mutedForeground))
    Column {
        REPORT_REASONS.forEachIndexed { index, option ->
            Row(
                Modifier.fillMaxWidth().heightIn(min = 48.dp).pressable { reason = option }.semantics(mergeDescendants = true) { role = Role.RadioButton; selected = reason == option },
                verticalAlignment = Alignment.CenterVertically,
            ) {
                BasicText(option.label, style = TypeSize.Body.style().copy(color = palette.foreground), modifier = Modifier.weight(1f))
                Icon(if (reason == option) Icons.Rounded.RadioButtonChecked else Icons.Rounded.RadioButtonUnchecked, contentDescription = null, tint = if (reason == option) palette.foreground else palette.subtleForeground)
            }
            if (index < REPORT_REASONS.lastIndex) HorizontalDivider(color = palette.hairline)
        }
    }
    BasicTextField(
        value = words,
        onValueChange = { words = it.take(REPORT_NOTE_LIMIT) },
        textStyle = TypeSize.Body.style().copy(color = palette.foreground),
        cursorBrush = SolidColor(palette.foreground),
        minLines = 2,
        maxLines = 4,
        modifier = Modifier.fillMaxWidth().semantics { contentDescription = "Anything to add" },
        decorationBox = { field ->
            Box(Modifier.fillMaxWidth().background(palette.muted, RoundedCornerShape(Radius.Field.dp)).padding(12.dp)) {
                if (words.isEmpty()) BasicText("Anything to add (optional)", style = TypeSize.Body.style().copy(color = palette.subtleForeground))
                field()
            }
        },
    )
    failure?.let { BasicText(it, style = TypeSize.Caption.style().copy(color = palette.destructive), modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }) }
    PrimaryButton("Send report", enabled = reason != null, busy = sending) {
        val chosen = reason ?: return@PrimaryButton
        sending = true
        failure = null
        scope.launch {
            failure = send(chosen, words)
            sent = failure == null
            sending = false
        }
    }
}
