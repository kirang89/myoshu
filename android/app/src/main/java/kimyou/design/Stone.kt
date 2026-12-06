package kimyou.design

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * A Go stone, lit from the top left, for lists and player rows. Decorative: whatever it stands
 * for is also said in text, so screen readers skip it.
 */
@Composable
fun Stone(black: Boolean, modifier: Modifier = Modifier, size: Dp = 20.dp) {
    Canvas(modifier.size(size)) {
        val radius = this.size.minDimension / 2
        val light = Offset(center.x - radius * 0.35f, center.y - radius * 0.35f)
        val colors = if (black) listOf(Color(0xFF5A5A5A), Color(0xFF111111)) else listOf(Color(0xFFFFFFFF), Color(0xFFD9D2C8))
        drawCircle(Brush.radialGradient(colors, center = light, radius = radius * 1.6f), radius)
        // An edge, so a white stone shows on a light surface.
        drawCircle(Color(0x33000000), radius - 0.5.dp.toPx(), style = Stroke(1.dp.toPx()))
    }
}
