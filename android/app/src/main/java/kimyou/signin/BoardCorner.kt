package kimyou.signin

import android.content.Context
import android.graphics.BlurMaskFilter
import android.graphics.Paint
import android.provider.Settings
import android.view.HapticFeedbackConstants
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.AnimationVector1D
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.TargetBasedAnimation
import androidx.compose.animation.core.VectorConverter
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import kimyou.design.drawStone
import kotlinx.coroutines.withTimeoutOrNull

/**
 * A wooden 19×19 board that runs off the top and left of the screen, as if the phone were lying
 * on it: only its lower right corner, its edge and a joseki show. The corner sits [CORNER_INSET]
 * in from the lower right of the space given. Decorative, so screen readers skip it.
 *
 * When the screen first shows, the joseki is played out: each stone settles onto the board in
 * turn, a little after the one before. With animations turned off, the stones are simply there.
 */
@Composable
internal fun BoardCorner(modifier: Modifier = Modifier) {
    val view = LocalView.current
    // A light tick as each stone lands, as the system's touch feedback setting allows.
    val playing = rememberPlaying { view.performHapticFeedback(HapticFeedbackConstants.CLOCK_TICK) }
    Canvas(modifier) {
        val corner = Offset(size.width - CORNER_INSET.toPx(), size.height - CORNER_INSET.toPx())
        rotate(TILT_DEGREES, pivot = corner) { drawBoard(corner, playing.value) }
    }
}

/**
 * Milliseconds into playing the stones out, up to [PLAYING_MS], calling [onLanded] as each stone
 * lands. Only once: not again when the screen is rotated, and not at all when the system's
 * animations are off.
 */
@Composable
private fun rememberPlaying(onLanded: () -> Unit): Animatable<Float, AnimationVector1D> {
    val context = LocalContext.current
    var played by rememberSaveable { mutableStateOf(false) }
    val clock = remember { Animatable(if (played || animationsOff(context)) PLAYING_MS.toFloat() else 0f) }
    LaunchedEffect(Unit) {
        if (clock.value < PLAYING_MS) {
            awaitSteadyFrames()
            var landed = 0
            clock.animateTo(PLAYING_MS.toFloat(), tween(PLAYING_MS - clock.value.toInt(), easing = LinearEasing)) {
                val now = ((value - LANDS_AT_MS) / STONE_GAP_MS).toInt() + 1
                if (now > landed && landed < STONES.size) {
                    landed = now.coerceAtMost(STONES.size)
                    onLanded()
                }
            }
        }
        played = true
    }
    return clock
}

/**
 * Returns once frames have come steadily for a while, or after [STEADY_WAIT_MS] regardless. The app
 * does its heaviest work as it starts, on the same thread that draws; stones played out meanwhile
 * would land in a lump after a stall.
 */
private suspend fun awaitSteadyFrames() {
    withTimeoutOrNull(STEADY_WAIT_MS) {
        var last = withFrameNanos { it }
        var steady = 0
        while (steady < STEADY_FRAMES) {
            val now = withFrameNanos { it }
            steady = if (now - last < STEADY_FRAME_NANOS) steady + 1 else 0
            last = now
        }
    }
}

/** Animations off in the developer options, or "Remove animations" in accessibility. */
private fun animationsOff(context: Context): Boolean =
    Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f

/** Milliseconds since [index]'s stone started down, at [playing] ms; negative if it hasn't. */
private fun sinceStart(index: Int, playing: Float): Float = playing - index * STONE_GAP_MS

/** How visible a stone is, [since] ms after it started down: it fades in quickly as it drops. */
private fun shown(since: Float): Float = LinearOutSlowInEasing.transform((since / APPEAR_MS).coerceIn(0f, 1f))

/**
 * How high a stone is above the board, [since] ms after it started down: from 1 (held up) to 0 (on
 * the board), on a spring with a little give, so it presses just past flat and settles back, as a
 * stone set down firmly seems to.
 */
private fun height(since: Float): Float = if (since <= 0f) 1f else LANDING.getValueFromNanos((since * NANOS_PER_MS).toLong())

/** The fall: stiff, so it's quick, and damped well short of a bounce. */
private val LANDING = TargetBasedAnimation(
    spring(dampingRatio = 0.55f, stiffness = 700f),
    Float.VectorConverter,
    initialValue = 1f,
    targetValue = 0f
)
private val SETTLE_MS = (LANDING.durationNanos / NANOS_PER_MS).toInt()

/** When a stone first reaches the board, in ms after it started down: when the tick is felt. */
private val LANDS_AT_MS = (0..SETTLE_MS).first { height(it.toFloat()) <= 0f }
private const val NANOS_PER_MS = 1_000_000L
private const val APPEAR_MS = 120f

private const val STEADY_WAIT_MS = 3_000L

/** About a quarter of a second of frames, none of them late enough to show as a jump. */
private const val STEADY_FRAMES = 15
private const val STEADY_FRAME_NANOS = 34_000_000L
private const val STONE_GAP_MS = 90

/** A stone starts this much larger, as if just above the board, and shrinks onto it. */
private const val LIFT = 0.14f
private const val OPAQUE = 255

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
private val PLAYING_MS = STONE_GAP_MS * (STONES.size - 1) + SETTLE_MS

private fun DrawScope.drawBoard(corner: Offset, playing: Float) {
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
    STONES.forEachIndexed { index, stone ->
        val since = sinceStart(index, playing)
        if (since > 0f) drawPlaced(stone.black, point(stone.column, stone.row), stoneRadius, since, index.toLong())
    }
    val lastMove = STONES.last()
    drawCircle(
        LAST_MOVE.copy(alpha = LAST_MOVE.alpha * shown(sinceStart(STONES.lastIndex, playing) - LANDS_AT_MS)),
        stoneRadius * LAST_MOVE_RING,
        point(lastMove.column, lastMove.row),
        style = Stroke(2.dp.toPx())
    )
}

/** A stone [since] ms after it started down: fading in, and shrinking onto its shadow as it lands. */
private fun DrawScope.drawPlaced(black: Boolean, at: Offset, radius: Float, since: Float, grain: Long) {
    val height = height(since)
    val shown = shown(since)
    // The shadow starts further off, as from a stone held above the board, and closes in as it lands.
    drawCircle(
        STONE_SHADOW.copy(alpha = STONE_SHADOW.alpha * shown),
        radius,
        at + Offset(0f, (2.dp + 6.dp * height.coerceAtLeast(0f)).toPx())
    )
    val scaled = radius * (1f + LIFT * height)
    if (shown >= 1f) {
        drawStone(black, at, scaled, grain)
        return
    }
    drawIntoCanvas { canvas ->
        val bounds = Rect(at, scaled + 1f)
        val native = canvas.nativeCanvas
        native.saveLayerAlpha(bounds.left, bounds.top, bounds.right, bounds.bottom, (shown * OPAQUE).toInt())
        drawStone(black, at, scaled, grain)
        native.restore()
    }
}

private fun Path.shifted(by: Offset) = Path().also { it.addPath(this, by) }
