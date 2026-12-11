package myoshu.design

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin
import kotlin.random.Random

/**
 * A Go stone, lit from the top left and resting on the surface, for lists and player rows.
 * Decorative: whatever it stands for is also said in text, so screen readers skip it.
 */
@Composable
fun Stone(black: Boolean, modifier: Modifier = Modifier, size: Dp = 20.dp, grain: Long = 0) {
    Canvas(modifier.size(size)) {
        drawStoneShadow()
        drawStone(black, grain = grain)
    }
}

/** Half a black stone and half a white one: a colour not yet decided. Decorative, as [Stone] is. */
@Composable
fun EitherStone(modifier: Modifier = Modifier, size: Dp = 20.dp) {
    Canvas(modifier.size(size)) {
        drawStoneShadow()
        clipRect(right = center.x) { drawStone(black = true) }
        clipRect(left = center.x) { drawStone(black = false) }
    }
}

// Shell white, warm, greying only where it curves away from the light; slate black, never quite
// black, with a blue-grey cast where the light catches it.
private val WHITE_BODY = listOf(Color(0xFFFFFDF9), Color(0xFFF3EEE6), Color(0xFFD6CEC2))
private val BLACK_BODY = listOf(Color(0xFF4B4E54), Color(0xFF232427), Color(0xFF0C0C0D))

/** Where the light falls, as a share of the radius up and left of the centre. */
private const val LIGHT_OFFSET = 0.38f

/** How far the body's shading reaches from the light, in radii. */
private const val SHADE_REACH = 1.55f

/** The sheen at the light: how strong, and how wide in radii. */
private const val WHITE_SHEEN = 0.85f
private const val BLACK_SHEEN = 0.28f
private const val SHEEN_REACH = 0.5f

/** The rim darkening as the stone curves under, from this share of the radius out. */
private const val RIM_FROM = 0.78f
private const val WHITE_RIM = 0.16f
private const val BLACK_RIM = 0.45f

/** Light bouncing back up off the surface onto the lower right of a black stone. */
private const val BOUNCE = 0.1f
private const val BOUNCE_OFFSET = 0.42f

/** The contact shadow: how far it falls down and right, in radii, and how far it spreads. */
private const val SHADOW_RIGHT = 0.06f
private const val SHADOW_DOWN = 0.14f
private const val SHADOW_SPREAD = 1.1f

/** Where the shadow starts to soften, as a share of its radius. */
private const val SHADOW_SOFT_FROM = 0.8f

/**
 * Draws a stone of [radius] at [at], by default filling the drawing area. A white stone's shell
 * grain follows [grain], so stones drawn with different values don't look stamped from one.
 */
fun DrawScope.drawStone(black: Boolean, at: Offset = center, radius: Float = size.minDimension / 2, grain: Long = 0) {
    val light = Offset(at.x - radius * LIGHT_OFFSET, at.y - radius * LIGHT_OFFSET)
    drawCircle(Brush.radialGradient(if (black) BLACK_BODY else WHITE_BODY, light, radius * SHADE_REACH), radius, at)
    if (!black) drawShellGrain(at, radius, grain)
    drawCircle(
        Brush.radialGradient(
            RIM_FROM to Color.Transparent,
            1f to Color.Black.copy(alpha = if (black) BLACK_RIM else WHITE_RIM),
            center = at,
            radius = radius
        ),
        radius,
        at
    )
    if (black) {
        val bounce = Offset(at.x + radius * BOUNCE_OFFSET, at.y + radius * BOUNCE_OFFSET)
        drawCircle(
            Brush.radialGradient(listOf(Color.White.copy(alpha = BOUNCE), Color.Transparent), bounce, radius * SHEEN_REACH),
            radius,
            at
        )
    }
    drawCircle(
        Brush.radialGradient(
            listOf(Color.White.copy(alpha = if (black) BLACK_SHEEN else WHITE_SHEEN), Color.Transparent),
            light,
            radius * SHEEN_REACH
        ),
        radius,
        at
    )
}

/**
 * The fine growth lines of a clam-shell stone: arcs around a point beyond the stone's edge, so
 * they cross it gently curved and nearly parallel, unevenly spaced and of uneven strength. Drawn
 * under the sheen, which washes them out where the light falls, as it does on a real stone.
 */
private fun DrawScope.drawShellGrain(at: Offset, radius: Float, grain: Long) {
    val random = Random(grain)
    val angle = random.nextDouble(0.0, 2 * PI)
    val hinge = at + Offset(cos(angle).toFloat(), sin(angle).toFloat()) * (radius * HINGE_DISTANCE)
    val width = max(GRAIN_WIDTH.toPx(), 1f)
    // From the arc that grazes the near edge to the one that grazes the far edge.
    val from = radius * (HINGE_DISTANCE - 1f)
    val step = radius * 2f / GRAIN_LINES
    clipPath(Path().apply { addOval(Rect(at, radius)) }) {
        for (line in 0 until GRAIN_LINES) {
            // Each line sits somewhere in its own spacing, not always in the middle.
            val within = random.nextFloat() * GRAIN_JITTER + (1f - GRAIN_JITTER) / 2
            drawCircle(
                GRAIN_COLOUR.copy(alpha = GRAIN_ALPHA * (GRAIN_ALPHA_LOW + random.nextFloat())),
                from + step * (line + within),
                hinge,
                style = Stroke(width)
            )
        }
    }
}

/** How many lines cross the stone, and how much of its spacing each may wander over. */
private const val GRAIN_LINES = 13
private const val GRAIN_JITTER = 0.6f

/** How far the lines' centre is from the stone's, in radii: further makes them straighter. */
private const val HINGE_DISTANCE = 2.6f

private val GRAIN_COLOUR = Color(0xFF8A7658)
private val GRAIN_WIDTH = 0.4.dp

/** Each line's strength: [GRAIN_ALPHA] times somewhere from [GRAIN_ALPHA_LOW] to one more than it. */
private const val GRAIN_ALPHA = 0.16f
private const val GRAIN_ALPHA_LOW = 0.3f

/** A soft contact shadow, down and to the right, for a stone filling the drawing area. */
private fun DrawScope.drawStoneShadow() {
    val radius = size.minDimension / 2
    val at = center + Offset(radius * SHADOW_RIGHT, radius * SHADOW_DOWN)
    drawCircle(
        Brush.radialGradient(
            SHADOW_SOFT_FROM to SHADOW,
            1f to Color.Transparent,
            center = at,
            radius = radius * SHADOW_SPREAD
        ),
        radius * SHADOW_SPREAD,
        at
    )
}

private val SHADOW = Color(0x47000000)
