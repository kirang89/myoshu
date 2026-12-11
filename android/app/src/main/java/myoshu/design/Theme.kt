package myoshu.design

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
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
 * Myoshu's look: Material 3 Expressive (its shapes, springy motion and components) in Myoshu's warm
 * colours (Look.kt) or monochrome, one palette for light and one for dark. Myoshu's is like a
 * wooden board in lamplight: warm paper with burnt sienna when light, dark
 * umber with honey when dark. Text is set in Allo (Type.kt). The colours are fixed rather than taken
 * from the wallpaper (dynamic colour), so the warmth stays. Every text colour has at least 4.5:1
 * contrast with the surfaces it sits on.
 */
@Composable
fun MyoshuTheme(choice: ThemeChoice, light: Palette, dark: Palette, content: @Composable () -> Unit) {
    val target = if (choice.isDark()) dark.look(dark = true) else light.look(dark = false)
    LookFade(target) { look ->
        CompositionLocalProvider(LocalWin provides look.win, LocalLoss provides look.loss) {
            MaterialExpressiveTheme(
                colorScheme = look.scheme,
                motionScheme = MyoshuMotion,
                typography = AlloTypography,
                content = content
            )
        }
    }
}

/**
 * Light and dark, or one palette and another, swap in a fade-through, Material's pattern for unrelated content: the old screen
 * fades out, then the new one fades in. Easing each colour across instead would take text and
 * background through the same grey at once, and the text would vanish halfway; so would a cross
 * fade. Restyling the whole app takes a while, so it happens unseen: a still of the old screen
 * covers it, then fades out to the background, and the app fades in in [content]'s new look.
 */
@Composable
private fun LookFade(look: Look, content: @Composable (Look) -> Unit) {
    var shown by remember { mutableStateOf(look) }
    val screen = rememberGraphicsLayer()
    var still by remember { mutableStateOf<ImageBitmap?>(null) }
    val stillAlpha = remember { Animatable(0f) }
    val appAlpha = remember { Animatable(1f) }
    LaunchedEffect(look) {
        if (look == shown) return@LaunchedEffect
        try {
            still = screen.toImageBitmap()
            stillAlpha.snapTo(1f)
            appAlpha.snapTo(0f)
            shown = look
            // Frames for the app to restyle and draw, unseen under the still.
            repeat(RESTYLE_FRAMES) { withFrameNanos { } }
            stillAlpha.animateTo(0f, tween(FADE_OUT_MS))
            appAlpha.animateTo(1f, tween(THEME_FADE_MS - FADE_OUT_MS))
        } finally {
            // Also when the look changes again partway: never left hidden or covered.
            still = null
            withContext(NonCancellable) {
                stillAlpha.snapTo(0f)
                appAlpha.snapTo(1f)
            }
        }
    }
    val backdrop by animateColorAsState(shown.scheme.background, MyoshuMotion.slowEffectsSpec(), label = "backdrop")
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
            content(shown)
        }
    }
}

private const val RESTYLE_FRAMES = 2

private const val THEME_FADE_MS = 300

internal val WarmLight: ColorScheme = lightColorScheme(
    primary = Color(0xFF8B4A1C),
    onPrimary = Color(0xFFFFFFFF),
    primaryContainer = Color(0xFFE8D8C7),
    onPrimaryContainer = Color(0xFF331200),
    inversePrimary = Color(0xFFFFB68A),
    secondary = Color(0xFF765847),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFE8D8C7),
    onSecondaryContainer = Color(0xFF2B160A),
    tertiary = Color(0xFF5F6135),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFE5E6AF),
    onTertiaryContainer = Color(0xFF1C1D00),
    background = Color(0xFFFCF7EC),
    onBackground = Color(0xFF221A14),
    surface = Color(0xFFFCF7EC),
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
    surfaceBright = Color(0xFFFCF7EC),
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
    secondaryContainer = Color(0xFF5A4630),
    onSecondaryContainer = Color(0xFFF6DECB),
    tertiary = Color(0xFFC9C69A),
    onTertiary = Color(0xFF323018),
    tertiaryContainer = Color(0xFF45432C),
    onTertiaryContainer = Color(0xFFE7E3B8),
    background = Color(0xFF2C2113),
    onBackground = Color(0xFFEEE3D3),
    surface = Color(0xFF2C2113),
    onSurface = Color(0xFFEEE3D3),
    surfaceVariant = Color(0xFF524430),
    onSurfaceVariant = Color(0xFFCFC0A9),
    surfaceTint = Color(0xFFEDB88E),
    inverseSurface = Color(0xFFEEE3D3),
    inverseOnSurface = Color(0xFF3A2E1E),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF8C1D18),
    onErrorContainer = Color(0xFFFFDAD6),
    outline = Color(0xFF9C8C74),
    outlineVariant = Color(0xFF524430),
    scrim = Color(0xFF000000),
    surfaceBright = Color(0xFF584830),
    surfaceDim = Color(0xFF2C2113),
    surfaceContainerLowest = Color(0xFF241B0F),
    surfaceContainerLow = Color(0xFF342818),
    surfaceContainer = Color(0xFF3C2F1C),
    surfaceContainerHigh = Color(0xFF463822),
    surfaceContainerHighest = Color(0xFF51412A)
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
