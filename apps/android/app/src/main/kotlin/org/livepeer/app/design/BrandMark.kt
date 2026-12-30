package org.livepeer.app.design

import android.graphics.Paint
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.BasicText
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import org.livepeer.app.generated.TypeSize

/** An instance's mark, drawn from its SVG path data so it scales and tints like type. */
class VectorMark(val viewBox: Rect, val path: Path) {
    companion object {
        private val VIEW_BOX = Regex("""viewBox="([^"]+)"""")
        private val PATH = Regex("""<path[^>]*\sd="([^"]+)"""")

        /** A mark made only of paths, or null for anything else (shapes, text, images). */
        fun parse(svg: String): VectorMark? {
            val box = VIEW_BOX.find(svg)?.groupValues?.get(1)?.split(Regex("[ ,]+"))?.mapNotNull { it.toFloatOrNull() }?.takeIf { it.size == 4 } ?: return null
            val parts = PATH.findAll(svg).map { it.groupValues[1] }.toList().ifEmpty { return null }
            val path = Path()
            for (data in parts) path.addPath(runCatching { PathParser().parsePathString(data).toPath() }.getOrNull() ?: return null)
            return VectorMark(Rect(box[0], box[1], box[0] + box[2], box[1] + box[3]), path)
        }
    }
}

/**
 * The instance's mark, as tall as it is told: its own symbol when there is one, the first letter of its name otherwise.
 * At heights that divide by 12 Livepeer's squares are whole dp.
 */
@Composable
fun BrandSymbol(mark: VectorMark?, name: String, colour: Color, height: Dp) {
    if (mark == null) {
        BasicText(name.take(1), style = TypeSize.Body.style(FontWeight.SemiBold).copy(color = colour, textAlign = TextAlign.Center), modifier = Modifier.width(height))
        return
    }
    Canvas(Modifier.size(width = height * minOf(mark.viewBox.width / mark.viewBox.height, 2f), height = height)) {
        val scale = minOf(size.width / mark.viewBox.width, size.height / mark.viewBox.height)
        withTransform({
            translate((size.width - mark.viewBox.width * scale) / 2, (size.height - mark.viewBox.height * scale) / 2)
            scale(scale, scale, pivot = androidx.compose.ui.geometry.Offset.Zero)
            translate(-mark.viewBox.left, -mark.viewBox.top)
        }) { drawPath(mark.path, colour) }
    }
}

/** The instance's mark and the glowing badge of the product you are in, as on the web. Read out as that one word. */
@Composable
fun BrandLabel(mark: VectorMark?, name: String, product: String, modifier: Modifier = Modifier) {
    Row(modifier.clearAndSetSemantics { contentDescription = product }, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        BrandSymbol(mark, name, LocalPalette.current.foreground, 24.dp)
        BrandBadge(product)
    }
}

private val DEEP_GREEN = Color(0xFF0B3D26)

/**
 * The product's name beside the mark: the web's glowing pill (`.brand-badge` in tokens.css), at rest. It says where
 * you are and does nothing, so it may be green.
 */
@Composable
fun BrandBadge(label: String, modifier: Modifier = Modifier) {
    val palette = LocalPalette.current
    val dark = palette.background.luminance() < 0.5f
    val near = palette.brand
    // The far end of its light: paler than the brand's colour on the dark theme, deeper on the light one.
    val far = if (dark) lerp(near, Color.White, 0.6f) else lerp(near, DEEP_GREEN, 0.45f)
    // In dp as sp, so it keeps the mark's size when text grows.
    val size = with(LocalDensity.current) { 10.dp.toSp() }
    Box(
        modifier
            .height(19.dp)
            .drawBehind {
                val glow = Paint().apply {
                    isAntiAlias = true
                    color = lerp(palette.background, near, 0.09f).toArgb()
                    setShadowLayer(8.dp.toPx(), 0f, 0f, near.copy(alpha = if (dark) 0.45f else 0.3f).toArgb())
                }
                val round = this.size.height / 2
                drawIntoCanvas { it.nativeCanvas.drawRoundRect(0f, 0f, this.size.width, this.size.height, round, round, glow) }
            }
            .border(1.5.dp, Brush.sweepGradient(listOf(near, far, near, near.copy(alpha = 0.55f), near)), CircleShape)
            .padding(start = 8.5.dp, end = 7.5.dp), // The last letter brings its own space.
        contentAlignment = Alignment.Center,
    ) {
        BasicText(
            label.uppercase(),
            style = TextStyle(brush = Brush.verticalGradient(listOf(far, near)), fontFamily = TypeSize.Caption.style().fontFamily, fontSize = size, fontWeight = FontWeight.SemiBold, letterSpacing = 0.1.em),
            maxLines = 1,
        )
    }
}

