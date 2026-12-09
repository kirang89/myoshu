package kimyou.design

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.withContext

/** Light, dark, or whichever the system uses. */
enum class ThemeChoice { SYSTEM, LIGHT, DARK }

@Composable
fun ThemeChoice.isDark(): Boolean = when (this) {
    ThemeChoice.SYSTEM -> isSystemInDarkTheme()
    ThemeChoice.LIGHT -> false
    ThemeChoice.DARK -> true
}

/**
 * Kimyou's look: Material 3 Expressive (its shapes, springy motion and components) in the chosen
 * palette (Palettes.kt). Kimyou's own is warm, like a wooden board in lamplight: warm paper with
 * burnt sienna when light, a calm warm grey with honey when dark. Text is set in Allo (Type.kt). The
 * colours are fixed rather than taken from the wallpaper (dynamic colour), so a palette looks as
 * it should. Every text colour has at least 4.5:1 contrast with the surfaces it sits on.
 */
@Composable
fun KimyouTheme(choice: ThemeChoice, palette: Palette, content: @Composable () -> Unit) {
    ModeFade(choice.isDark(), background = { palette.look(it).scheme.background }) { dark ->
        val look = palette.look(dark)
        // A palette change keeps light or dark, so its colours ease over. Across light and dark
        // they change at once, out of sight (ModeFade).
        val drawn = remember { DrawnMode(dark) }
        val instantly = drawn.dark != dark
        SideEffect { drawn.dark = dark }
        CompositionLocalProvider(LocalWin provides look.win.faded(instantly), LocalLoss provides look.loss.faded(instantly)) {
            MaterialExpressiveTheme(
                colorScheme = fading(look.scheme, instantly),
                motionScheme = KimyouMotion,
                typography = AlloTypography,
                content = content
            )
        }
    }
}

/**
 * Light and dark swap in a fade-through, Material's pattern for unrelated content: the old screen
 * fades out, then the new one fades in. Easing each colour across instead would take text and
 * background through the same grey at once, and the text would vanish halfway; so would a cross
 * fade. Restyling the whole app takes a while, so it happens unseen: a still of the old screen
 * covers it, then fades out to the background, and the app fades in in [content]'s new mode.
 */
@Composable
private fun ModeFade(dark: Boolean, background: (Boolean) -> Color, content: @Composable (dark: Boolean) -> Unit) {
    var shownDark by remember { mutableStateOf(dark) }
    val screen = rememberGraphicsLayer()
    var still by remember { mutableStateOf<ImageBitmap?>(null) }
    val stillAlpha = remember { Animatable(0f) }
    val appAlpha = remember { Animatable(1f) }
    LaunchedEffect(dark) {
        if (dark == shownDark) return@LaunchedEffect
        try {
            still = screen.toImageBitmap()
            stillAlpha.snapTo(1f)
            appAlpha.snapTo(0f)
            shownDark = dark
            // Frames for the app to restyle and draw, unseen under the still.
            repeat(RESTYLE_FRAMES) { withFrameNanos { } }
            stillAlpha.animateTo(0f, tween(FADE_OUT_MS))
            appAlpha.animateTo(1f, tween(THEME_FADE_MS - FADE_OUT_MS))
        } finally {
            // Also when the mode flips again partway: never left hidden or covered.
            still = null
            withContext(NonCancellable) {
                stillAlpha.snapTo(0f)
                appAlpha.snapTo(1f)
            }
        }
    }
    val backdrop by animateColorAsState(background(shownDark), KimyouMotion.slowEffectsSpec(), label = "backdrop")
    Box(
        Modifier
            .fillMaxSize()
            .background(backdrop)
            .drawWithContent {
                drawContent()
                still?.let { drawImage(it, alpha = stillAlpha.value) }
            }
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .graphicsLayer { alpha = appAlpha.value }
                // Kept as a layer so there's a still of the last frame to take when the mode changes.
                .drawWithContent {
                    screen.record { this@drawWithContent.drawContent() }
                    drawLayer(screen)
                }
        ) {
            content(shownDark)
        }
    }
}

private const val RESTYLE_FRAMES = 2

/**
 * [target], with each colour easing over from the last scheme when it changes: picking another
 * palette, or light or dark, recolours the whole app at once in a short fade rather than a cut.
 */
@Composable
private fun fading(target: ColorScheme, instantly: Boolean): ColorScheme = target.copy(
    primary = target.primary.faded(instantly),
    onPrimary = target.onPrimary.faded(instantly),
    primaryContainer = target.primaryContainer.faded(instantly),
    onPrimaryContainer = target.onPrimaryContainer.faded(instantly),
    inversePrimary = target.inversePrimary.faded(instantly),
    secondary = target.secondary.faded(instantly),
    onSecondary = target.onSecondary.faded(instantly),
    secondaryContainer = target.secondaryContainer.faded(instantly),
    onSecondaryContainer = target.onSecondaryContainer.faded(instantly),
    tertiary = target.tertiary.faded(instantly),
    onTertiary = target.onTertiary.faded(instantly),
    tertiaryContainer = target.tertiaryContainer.faded(instantly),
    onTertiaryContainer = target.onTertiaryContainer.faded(instantly),
    background = target.background.faded(instantly),
    onBackground = target.onBackground.faded(instantly),
    surface = target.surface.faded(instantly),
    onSurface = target.onSurface.faded(instantly),
    surfaceVariant = target.surfaceVariant.faded(instantly),
    onSurfaceVariant = target.onSurfaceVariant.faded(instantly),
    surfaceTint = target.surfaceTint.faded(instantly),
    inverseSurface = target.inverseSurface.faded(instantly),
    inverseOnSurface = target.inverseOnSurface.faded(instantly),
    error = target.error.faded(instantly),
    onError = target.onError.faded(instantly),
    errorContainer = target.errorContainer.faded(instantly),
    onErrorContainer = target.onErrorContainer.faded(instantly),
    outline = target.outline.faded(instantly),
    outlineVariant = target.outlineVariant.faded(instantly),
    scrim = target.scrim.faded(instantly),
    surfaceBright = target.surfaceBright.faded(instantly),
    surfaceDim = target.surfaceDim.faded(instantly),
    surfaceContainer = target.surfaceContainer.faded(instantly),
    surfaceContainerHigh = target.surfaceContainerHigh.faded(instantly),
    surfaceContainerHighest = target.surfaceContainerHighest.faded(instantly),
    surfaceContainerLow = target.surfaceContainerLow.faded(instantly),
    surfaceContainerLowest = target.surfaceContainerLowest.faded(instantly),
    primaryFixed = target.primaryFixed.faded(instantly),
    primaryFixedDim = target.primaryFixedDim.faded(instantly),
    onPrimaryFixed = target.onPrimaryFixed.faded(instantly),
    onPrimaryFixedVariant = target.onPrimaryFixedVariant.faded(instantly),
    secondaryFixed = target.secondaryFixed.faded(instantly),
    secondaryFixedDim = target.secondaryFixedDim.faded(instantly),
    onSecondaryFixed = target.onSecondaryFixed.faded(instantly),
    onSecondaryFixedVariant = target.onSecondaryFixedVariant.faded(instantly),
    tertiaryFixed = target.tertiaryFixed.faded(instantly),
    tertiaryFixedDim = target.tertiaryFixedDim.faded(instantly),
    onTertiaryFixed = target.onTertiaryFixed.faded(instantly),
    onTertiaryFixedVariant = target.onTertiaryFixedVariant.faded(instantly)
)

/** This colour, easing to each new value on the slow effects spring, or not. Each call site keeps its own. */
@Composable
private fun Color.faded(instantly: Boolean): Color =
    animateColorAsState(this, if (instantly) snap() else KimyouMotion.slowEffectsSpec(), label = "theme").value

/** Light or dark as last drawn. Not state: only read in the composition that changes it. */
private class DrawnMode(var dark: Boolean)

private const val THEME_FADE_MS = 300

internal val WarmLight: ColorScheme = lightColorScheme(
    primary = Color(0xFF8B4A1C),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFFFDBC8),
    onPrimaryContainer = Color(0xFF331200),
    inversePrimary = Color(0xFFFFB68A),
    secondary = Color(0xFF765847),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFFFDBC9),
    onSecondaryContainer = Color(0xFF2B160A),
    tertiary = Color(0xFF5F6135),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFE5E6AF),
    onTertiaryContainer = Color(0xFF1C1D00),
    background = Color(0xFFFFF8F3),
    onBackground = Color(0xFF221A14),
    surface = Color(0xFFFFF8F3),
    onSurface = Color(0xFF221A14),
    surfaceVariant = Color(0xFFF4DED3),
    onSurfaceVariant = Color(0xFF53443C),
    surfaceTint = Color(0xFF8B4A1C),
    inverseSurface = Color(0xFF382E28),
    inverseOnSurface = Color(0xFFFEEDE4),
    error = Color(0xFFBA1A1A),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFFDAD6),
    onErrorContainer = Color(0xFF410002),
    outline = Color(0xFF85736A),
    outlineVariant = Color(0xFFD7C2B8),
    scrim = Color(0xFF000000),
    surfaceBright = Color(0xFFFFF8F3),
    surfaceDim = Color(0xFFE8D7CD),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFFFF1EA),
    surfaceContainer = Color(0xFFFCEBE1),
    surfaceContainerHigh = Color(0xFFF6E5DB),
    surfaceContainerHighest = Color(0xFFF0DFD6)
)

internal val WarmDark: ColorScheme = darkColorScheme(
    primary = Color(0xFFEDB88E),
    onPrimary = Color(0xFF4A2810),
    primaryContainer = Color(0xFF5C3F2A),
    onPrimaryContainer = Color(0xFFFFDCC4),
    inversePrimary = Color(0xFF8B4A1C),
    secondary = Color(0xFFDCC2AE),
    onSecondary = Color(0xFF3E2D21),
    secondaryContainer = Color(0xFF4D4036),
    onSecondaryContainer = Color(0xFFF6DECB),
    tertiary = Color(0xFFC9C69A),
    onTertiary = Color(0xFF323018),
    tertiaryContainer = Color(0xFF45432C),
    onTertiaryContainer = Color(0xFFE7E3B8),
    background = Color(0xFF1E1B18),
    onBackground = Color(0xFFECE4DA),
    surface = Color(0xFF1E1B18),
    onSurface = Color(0xFFECE4DA),
    surfaceVariant = Color(0xFF4A443E),
    onSurfaceVariant = Color(0xFFCBC0B4),
    surfaceTint = Color(0xFFEDB88E),
    inverseSurface = Color(0xFFECE4DA),
    inverseOnSurface = Color(0xFF332F2B),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF8C1D18),
    onErrorContainer = Color(0xFFFFDAD6),
    outline = Color(0xFF978C81),
    outlineVariant = Color(0xFF4A443E),
    scrim = Color(0xFF000000),
    surfaceBright = Color(0xFF45403B),
    surfaceDim = Color(0xFF1E1B18),
    surfaceContainerLowest = Color(0xFF181614),
    surfaceContainerLow = Color(0xFF252220),
    surfaceContainer = Color(0xFF2A2623),
    surfaceContainerHigh = Color(0xFF34302C),
    surfaceContainerHighest = Color(0xFF3F3A35)
)

private val LocalWin = staticCompositionLocalOf { Color.Unspecified }

/** Text for a game I won: the palette's green (or nearest), at 4.5:1 or more on the surfaces. */
val ColorScheme.win: Color
    @Composable @ReadOnlyComposable
    get() = LocalWin.current

private val LocalLoss = staticCompositionLocalOf { Color.Unspecified }

/** Text for a game I lost: the palette's red, calmer than its error colour where that's loud, at 4.5:1 or more on the surfaces. */
val ColorScheme.loss: Color
    @Composable @ReadOnlyComposable
    get() = LocalLoss.current
