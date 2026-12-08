package kimyou.design

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.MaterialExpressiveTheme
import androidx.compose.material3.MotionScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance

/** Light, dark, or whichever the system uses. */
enum class ThemeChoice { SYSTEM, LIGHT, DARK }

@Composable
fun ThemeChoice.isDark(): Boolean = when (this) {
    ThemeChoice.SYSTEM -> isSystemInDarkTheme()
    ThemeChoice.LIGHT -> false
    ThemeChoice.DARK -> true
}

/**
 * Kimyou's look: Material 3 Expressive (its shapes, springy motion and components) in warm
 * colours, like a wooden board in lamplight. Light is warm paper with burnt sienna; dark is warm
 * charcoal with honey. Text is set in Allo (Type.kt). The colours are fixed rather than taken from the wallpaper (dynamic
 * colour), so the app keeps its warmth. Every text colour has at least 4.5:1 contrast with the
 * surfaces it sits on.
 */
@Composable
fun KimyouTheme(choice: ThemeChoice, content: @Composable () -> Unit) {
    MaterialExpressiveTheme(
        colorScheme = if (choice.isDark()) WarmDark else WarmLight,
        motionScheme = MotionScheme.expressive(),
        typography = AlloTypography,
        content = content
    )
}

private val WarmLight: ColorScheme = lightColorScheme(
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

private val WarmDark: ColorScheme = darkColorScheme(
    primary = Color(0xFFFFB68A),
    onPrimary = Color(0xFF522300),
    primaryContainer = Color(0xFF6F3407),
    onPrimaryContainer = Color(0xFFFFDBC8),
    inversePrimary = Color(0xFF8B4A1C),
    secondary = Color(0xFFE6BEAA),
    onSecondary = Color(0xFF432B1D),
    secondaryContainer = Color(0xFF5C4132),
    onSecondaryContainer = Color(0xFFFFDBC9),
    tertiary = Color(0xFFC8CA95),
    onTertiary = Color(0xFF31320B),
    tertiaryContainer = Color(0xFF47491F),
    onTertiaryContainer = Color(0xFFE5E6AF),
    background = Color(0xFF19120D),
    onBackground = Color(0xFFEFDFD6),
    surface = Color(0xFF19120D),
    onSurface = Color(0xFFEFDFD6),
    surfaceVariant = Color(0xFF53443C),
    onSurfaceVariant = Color(0xFFD7C2B8),
    surfaceTint = Color(0xFFFFB68A),
    inverseSurface = Color(0xFFEFDFD6),
    inverseOnSurface = Color(0xFF382E28),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF93000A),
    onErrorContainer = Color(0xFFFFDAD6),
    outline = Color(0xFFA08D84),
    outlineVariant = Color(0xFF53443C),
    scrim = Color(0xFF000000),
    surfaceBright = Color(0xFF413731),
    surfaceDim = Color(0xFF19120D),
    surfaceContainerLowest = Color(0xFF140D08),
    surfaceContainerLow = Color(0xFF221A14),
    surfaceContainer = Color(0xFF261E18),
    surfaceContainerHigh = Color(0xFF312822),
    surfaceContainerHighest = Color(0xFF3D332C)
)

private val WinLight = Color(0xFF2E6B30)
private val WinDark = Color(0xFF8FD694)

/** The theme's surface is dark: for the few colours Material's scheme has no role for. */
private val ColorScheme.isDark: Boolean get() = surface.luminance() < HALF

private const val HALF = 0.5f

/** Text for a game I won: green, at 4.5:1 or more on the surfaces. */
val ColorScheme.win: Color get() = if (isDark) WinDark else WinLight

/** Text for a game I lost: the scheme's error red. */
val ColorScheme.loss: Color get() = error
