package kimyou.design

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.PowerManager
import android.view.WindowManager
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.ClipOp
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalGraphicsContext
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.HazeStyle
import dev.chrisbanes.haze.HazeTint
import dev.chrisbanes.haze.hazeEffect

/*
 * Frosted glass, for a bar that floats over scrolling content. Android 17 blurs its own UI this way
 * (the shade, volume, menus): a translucent tint of the surface over a strong blur of what's behind,
 * with a hairline edge and a soft shadow. Material 3 has no spec for it in apps yet, so this follows
 * that pattern, with two rules of its own: what sits on the glass keeps 3:1 contrast (WCAG's
 * non-text minimum) whatever passes behind it, and when the system says not to blur, the glass is
 * the same tint, solid.
 */

/**
 * Whether glass may blur what's behind it. RenderEffect blur needs Android 12 (API 31). Android turns
 * cross-window blur off when the person asks for less blur (developer options' "Allow window-level
 * blurs"), in battery saver, during tunnelled video and on GPUs that can't afford it; the app's own
 * blur follows the same switch, and battery saver too, since blurring every frame costs power.
 */
fun blurAllowed(sdk: Int, crossWindowBlur: Boolean, powerSave: Boolean): Boolean =
    sdk >= Build.VERSION_CODES.S && crossWindowBlur && !powerSave

/** [blurAllowed] on this device now, kept up to date as blur or battery saver is turned on or off. */
@Composable
fun rememberBlurAllowed(): Boolean {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S) return false
    val context = LocalContext.current
    val windows = remember(context) { context.getSystemService(WindowManager::class.java) }
    val power = remember(context) { context.getSystemService(PowerManager::class.java) }
    var crossWindowBlur by remember(context) { mutableStateOf(windows.isCrossWindowBlurEnabled) }
    var powerSave by remember(context) { mutableStateOf(power.isPowerSaveMode) }
    DisposableEffect(context) {
        // Called at once with the current value, then on each change.
        val blurListener = java.util.function.Consumer<Boolean> { crossWindowBlur = it }
        windows.addCrossWindowBlurEnabledListener(ContextCompat.getMainExecutor(context), blurListener)
        val powerReceiver = object : BroadcastReceiver() {
            override fun onReceive(context: Context, intent: Intent) {
                powerSave = power.isPowerSaveMode
            }
        }
        val powerFilter = IntentFilter(PowerManager.ACTION_POWER_SAVE_MODE_CHANGED)
        ContextCompat.registerReceiver(context, powerReceiver, powerFilter, ContextCompat.RECEIVER_NOT_EXPORTED)
        onDispose {
            windows.removeCrossWindowBlurEnabledListener(blurListener)
            context.unregisterReceiver(powerReceiver)
        }
    }
    return blurAllowed(Build.VERSION.SDK_INT, crossWindowBlur, powerSave)
}

/** How a piece of glass is drawn: its tint (with the opacity it's seen at over the blur), edge and shadow. */
@Immutable
data class GlassLook(val tint: Color, val alpha: Float, val edgeTop: Color, val edgeBottom: Color, val shadow: Color)

/**
 * Glass in this scheme for [ink], the colour drawn on it. The tint is a little lighter than the
 * surface when light (halfway to the lightest surface, as on the mockup) and the cards' container
 * colour when dark, so the glass sits just above the page. Its opacity rises from where it starts
 * as far as [inkOnGlassAlpha] needs for [ink] to keep 3:1 over the worst that can be behind it.
 *
 * Light glass keeps that over pure black, unblurred. Dark glass starts thinner, [DARK_GLASS_ALPHA],
 * and keeps it over [BLURRED_BRIGHT]: a dark page's bright things (text, stones, thumbnails) are
 * smaller than the blur and come through it as a mid grey, not white. Held to pure white, dark glass
 * had to be nearly opaque and looked like its own solid fallback.
 */
fun ColorScheme.glass(ink: Color): GlassLook {
    val dark = surface.luminance() < HALF
    val tint = if (dark) surfaceContainer else lerp(surface, surfaceContainerLowest, HALF)
    return GlassLook(
        tint = tint,
        alpha = if (dark) inkOnGlassAlpha(tint, ink, DARK_GLASS_ALPHA, BLURRED_BRIGHT) else inkOnGlassAlpha(tint, ink),
        // Lit from above: a bright hairline at the top fading to a faint dark one underneath.
        edgeTop = if (dark) onSurface.copy(alpha = EDGE_TOP_DARK) else surfaceContainerLowest.copy(alpha = EDGE_TOP_LIGHT),
        edgeBottom = onSurface.copy(alpha = EDGE_BOTTOM),
        shadow = scrim.copy(alpha = if (dark) SHADOW_DARK else SHADOW_LIGHT)
    )
}

/**
 * The least opacity, from [start] up, at which [tint] laid over [worst] (by default the worst there
 * is for [ink]: black under dark ink, white under light ink, before any blur softens it) still
 * leaves [ink] at [minContrast] or more. Blending is per channel in sRGB, as Android composites.
 */
fun inkOnGlassAlpha(
    tint: Color,
    ink: Color,
    start: Float = GLASS_ALPHA,
    worst: Color = if (ink.luminance() < tint.luminance()) Color.Black else Color.White,
    minContrast: Float = NON_TEXT_CONTRAST
): Float {
    var alpha = start
    while (alpha < 1f && contrast(ink, over(tint.copy(alpha = alpha), worst)) < minContrast) {
        alpha = (alpha + ALPHA_STEP).coerceAtMost(1f)
    }
    return alpha
}

/** [top] composited over the opaque [bottom], channel by channel in sRGB (Compose's lerp mixes in Oklab). */
fun over(top: Color, bottom: Color): Color {
    fun mix(under: Float, above: Float) = under + (above - under) * top.alpha
    return Color(mix(bottom.red, top.red), mix(bottom.green, top.green), mix(bottom.blue, top.blue))
}

/**
 * Draws this as glass of [look] in [shape], blurring what [state]'s sources draw behind it when
 * [blur], or as the solid tint when not. Content drawn after this modifier sits on the glass.
 */
@Composable
fun Modifier.glass(look: GlassLook, shape: Shape, state: HazeState, blur: Boolean): Modifier {
    val shadows = LocalGraphicsContext.current.shadowContext
    val shadow = remember(shadows, shape, look.shadow) {
        shadows.createDropShadowPainter(shape, Shadow(radius = SHADOW_RADIUS, color = look.shadow, offset = DpOffset(0.dp, SHADOW_Y)))
    }
    val surface = if (blur) {
        Modifier.hazeEffect(
            state,
            HazeStyle(
                backgroundColor = MaterialTheme.colorScheme.surface,
                tint = HazeTint(look.tint.copy(alpha = look.alpha)),
                blurRadius = BLUR_RADIUS,
                noiseFactor = NOISE
            )
        )
    } else {
        Modifier.background(look.tint)
    }
    return this
        // The shadow only outside the glass: under it, it would darken the tint and show through.
        .drawBehind {
            val outline = shape.createOutline(size, layoutDirection, this)
            val inside = Path().apply {
                when (outline) {
                    is Outline.Rectangle -> addRect(outline.rect)
                    is Outline.Rounded -> addRoundRect(outline.roundRect)
                    is Outline.Generic -> addPath(outline.path)
                }
            }
            clipPath(inside, ClipOp.Difference) { with(shadow) { draw(size) } }
        }
        .clip(shape)
        .then(surface)
        .border(1.dp, Brush.verticalGradient(listOf(look.edgeTop, look.edgeBottom)), shape)
}

/**
 * The mockup's opacity, a little over half. The palettes whose text is paler than Kimyou's own
 * (Catppuccin, Rosé Pine, Gruvbox, Kanagawa) need more to keep 3:1 when light, up to 0.7.
 */
const val GLASS_ALPHA = 0.55f

/** Dark glass's starting opacity: thin enough to read as glass over a dark page. */
const val DARK_GLASS_ALPHA = 0.4f

/** The brightest a dark page's content comes through a [BLUR_RADIUS] blur: a mid grey. */
val BLURRED_BRIGHT = Color(0xFF9A9A9A)

/** WCAG 2.1's minimum for icons and other non-text content. */
private const val NON_TEXT_CONTRAST = 3f
private const val ALPHA_STEP = 0.01f
private const val HALF = 0.5f

/** Strong enough that text behind becomes colour, not words, as the system's blur does. */
private val BLUR_RADIUS = 24.dp

/** A little grain, which reads as frosted rather than smeared. */
private const val NOISE = 0.08f

private const val EDGE_TOP_LIGHT = 0.7f
private const val EDGE_TOP_DARK = 0.14f
private const val EDGE_BOTTOM = 0.08f
private const val SHADOW_LIGHT = 0.14f
private const val SHADOW_DARK = 0.4f
private val SHADOW_RADIUS = 20.dp
private val SHADOW_Y = 6.dp
