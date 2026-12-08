package kimyou.signin

import android.graphics.BlurMaskFilter
import android.graphics.Paint
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.drawIntoCanvas
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.nativeCanvas
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.dp
import kimyou.design.drawStone

/**
 * A wooden 19×19 board that runs off the top and left of the screen, as if the phone were lying
 * on it: only its lower right corner, its edge and a joseki show. The corner sits [CORNER_INSET]
 * in from the lower right of the space given. Decorative, so screen readers skip it.
 */
@Composable
internal fun BoardCorner(modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val corner = Offset(size.width - CORNER_INSET.toPx(), size.height - CORNER_INSET.toPx())
        rotate(TILT_DEGREES, pivot = corner) { drawBoard(corner) }
    }
}

private const val LINES = 19
private val STEP = 32.dp
private val MARGIN = 30.dp
private val CORNER_INSET = 40.dp
private const val TILT_DEGREES = 8f
private val THICKNESS = 14.dp
private val BOARD_RADIUS = 22.dp
private val STONE_RADIUS = 15.dp

private val WOOD = listOf(Color(0xFFDDAA6E), Color(0xFFC98E54), Color(0xFFD9A467), Color(0xFFC68B51))

/** How far down the board the wood's colour bands drift, across its width, as a share of its side. */
private const val WOOD_SLANT = 0.18f

/** Where the shading along the bottom edge starts, as a share of the side. */
private const val EDGE_SHADE_FROM = 0.92f

/** The last-move ring's radius, as a share of the stone's. */
private const val LAST_MOVE_RING = 0.4f
private val GRAIN = Color(0x126E3C14)
private val GRAIN_SPACING = 15.dp
private val SIDE = Color(0xFF8E5A2C)
private val EDGE_SHADE = Color(0x403C1E08)
private val INK = Color(0x9E2D1605)
private val STAR_INK = Color(0xCC2D1605)
private val BOARD_SHADOW = Color(0x73000000)
private val STONE_SHADOW = Color(0x40000000)
private val LAST_MOVE = Color(0xD9FFFFFF)

/** A stone at (column, row), counted from the corner. */
private data class Placed(val column: Int, val row: Int, val black: Boolean)

/** A joseki, then a few stones further out. The last is the last move. */
private val STONES = listOf(
    Placed(9, 3, false), Placed(15, 3, true), Placed(10, 9, true), Placed(8, 14, false),
    Placed(3, 3, true), Placed(2, 5, false), Placed(5, 2, true), Placed(4, 2, false), Placed(4, 3, false),
    Placed(5, 3, true), Placed(2, 3, false), Placed(3, 6, true), Placed(6, 4, true), Placed(2, 2, true)
)
private val STAR_LINES = listOf(3, 9, 15)

private fun DrawScope.drawBoard(corner: Offset) {
    val side = (MARGIN * 2 + STEP * (LINES - 1)).toPx()
    val bounds = Rect(corner - Offset(side, side), corner)
    val radius = BOARD_RADIUS.toPx()
    val board = Path().apply {
        addRoundRect(RoundRect(bounds, bottomRight = CornerRadius(radius, radius)))
    }

    drawIntoCanvas { canvas ->
        val shadow = Paint().apply {
            color = BOARD_SHADOW.toArgb()
            maskFilter = BlurMaskFilter(40.dp.toPx(), BlurMaskFilter.Blur.NORMAL)
        }
        canvas.nativeCanvas.drawPath(board.shifted(Offset(10.dp.toPx(), 34.dp.toPx())).asAndroidPath(), shadow)
    }
    drawPath(board.shifted(Offset(0f, THICKNESS.toPx())), SIDE)

    clipPath(board) {
        drawRect(
            Brush.linearGradient(WOOD, start = bounds.topLeft, end = Offset(bounds.right, bounds.top + side * WOOD_SLANT)),
            bounds.topLeft,
            bounds.size
        )
        val spacing = GRAIN_SPACING.toPx()
        var x = bounds.left
        while (x < bounds.right) {
            drawLine(GRAIN, Offset(x, bounds.top), Offset(x, bounds.bottom), 2.dp.toPx())
            x += spacing
        }
        drawRect(
            Brush.verticalGradient(EDGE_SHADE_FROM to Color.Transparent, 1f to EDGE_SHADE, startY = bounds.top, endY = bounds.bottom),
            bounds.topLeft,
            Size(side, side)
        )
    }

    val step = STEP.toPx()
    val origin = corner - Offset(MARGIN.toPx(), MARGIN.toPx())
    fun point(column: Int, row: Int) = Offset(origin.x - column * step, origin.y - row * step)
    val last = LINES - 1
    for (i in 0..last) {
        val width = (if (i == 0 || i == last) 2 else 1).dp.toPx()
        drawLine(INK, point(i, 0), point(i, last), width)
        drawLine(INK, point(0, i), point(last, i), width)
    }
    for (column in STAR_LINES) for (row in STAR_LINES) drawCircle(STAR_INK, 4.dp.toPx(), point(column, row))

    val stoneRadius = STONE_RADIUS.toPx()
    for (stone in STONES) {
        val at = point(stone.column, stone.row)
        drawCircle(STONE_SHADOW, stoneRadius, at + Offset(0f, 2.dp.toPx()))
        drawStone(stone.black, at, stoneRadius)
    }
    val lastMove = STONES.last()
    drawCircle(LAST_MOVE, stoneRadius * LAST_MOVE_RING, point(lastMove.column, lastMove.row), style = Stroke(2.dp.toPx()))
}

private fun Path.shifted(by: Offset) = Path().also { it.addPath(this, by) }
