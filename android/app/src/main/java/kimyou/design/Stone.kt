package kimyou.design

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * A Go stone, lit from the top left, for lists and player rows. Decorative: whatever it stands
 * for is also said in text, so screen readers skip it.
 */
@Composable
fun Stone(black: Boolean, modifier: Modifier = Modifier, size: Dp = 20.dp) {
    Canvas(modifier.size(size)) { drawStone(black) }
}

/** Half a black stone and half a white one: a colour not yet decided. Decorative, as [Stone] is. */
@Composable
fun EitherStone(modifier: Modifier = Modifier, size: Dp = 20.dp) {
    Canvas(modifier.size(size)) {
        clipRect(right = center.x) { drawStone(black = true) }
        clipRect(left = center.x) { drawStone(black = false) }
    }
}

private val BLACK_SHADES = listOf(Color(0xFF5A5A5A), Color(0xFF111111))
private val WHITE_SHADES = listOf(Color(0xFFFFFFFF), Color(0xFFD9D2C8))
private val EDGE = Color(0x33000000)

/** Where the light falls, as a share of the radius up and left of the centre. */
private const val LIGHT_OFFSET = 0.35f

/** How far the shading reaches, in radii from the light. */
private const val SHADE_REACH = 1.6f

private fun DrawScope.drawStone(black: Boolean) {
    val radius = size.minDimension / 2
    val light = Offset(center.x - radius * LIGHT_OFFSET, center.y - radius * LIGHT_OFFSET)
    drawCircle(Brush.radialGradient(if (black) BLACK_SHADES else WHITE_SHADES, center = light, radius = radius * SHADE_REACH), radius)
    // An edge, so a white stone shows on a light surface.
    drawCircle(EDGE, radius - 0.5.dp.toPx(), style = Stroke(1.dp.toPx()))
}
