package myoshu.design

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.max

/**
 * A small picture of an empty board of this size: wood, lines and star points. It stands in for
 * a picture of the game's position until the core sends one. Decorative: the size is also said in
 * text, so screen readers skip it.
 */
@Composable
fun BoardThumbnail(width: Int, height: Int, modifier: Modifier = Modifier, size: Dp = 72.dp) {
    Canvas(modifier.size(size).clip(RoundedCornerShape(8.dp))) {
        drawRect(WOOD)
        if (width < 2 || height < 2) return@Canvas
        val cell = this.size.minDimension / max(width, height)
        // Centre a board that isn't square.
        val left = (this.size.width - cell * width) / 2 + cell / 2
        val top = (this.size.height - cell * height) / 2 + cell / 2
        val line = max(1f, 0.6.dp.toPx())
        for (x in 0 until width) {
            drawLine(LINE, Offset(left + x * cell, top), Offset(left + x * cell, top + (height - 1) * cell), line)
        }
        for (y in 0 until height) {
            drawLine(LINE, Offset(left, top + y * cell), Offset(left + (width - 1) * cell, top + y * cell), line)
        }
        if (width == height) {
            val star = max(1.2.dp.toPx(), cell * STAR_RADIUS)
            starPoints(width).forEach { (x, y) -> drawCircle(LINE, star, Offset(left + x * cell, top + y * cell)) }
        }
    }
}

/** The star points of the board sizes Goban draws; none for others. */
internal fun starPoints(size: Int): List<Pair<Int, Int>> {
    val lines = STAR_LINES[size] ?: return emptyList()
    val points = lines.flatMap { x -> lines.map { y -> x to y } }
    // 9×9 has the four corner points and tengen.
    return if (size == SMALL_BOARD) points + (SMALL_TENGEN to SMALL_TENGEN) else points
}

/** The lines star points sit on, by board size. */
private val STAR_LINES = mapOf(9 to listOf(2, 6), 13 to listOf(3, 6, 9), 19 to listOf(3, 9, 15))
private const val SMALL_BOARD = 9
private const val SMALL_TENGEN = 4

/** A star point's radius, as a share of the space between lines. */
private const val STAR_RADIUS = 0.14f

private val WOOD = Color(0xFFC99A5B)
private val LINE = Color(0xFF6B4A26)
