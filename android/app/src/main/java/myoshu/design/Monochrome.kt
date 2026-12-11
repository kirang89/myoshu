package myoshu.design

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color

/**
 * Monochrome: no hue anywhere but the board. Light is near-white paper with near-black text and
 * charcoal buttons; dark is the same turned over, charcoal with light grey buttons.
 */
internal val MonoLight: ColorScheme = lightColorScheme(
    primary = Color(0xFF36383A),
    onPrimary = Color(0xFFF5F5F5),
    primaryContainer = Color(0xFFE6E6E6),
    onPrimaryContainer = Color(0xFF161616),
    inversePrimary = Color(0xFFC8C8C8),
    secondary = Color(0xFF5C5C5C),
    onSecondary = Color(0xFFFFFFFF),
    secondaryContainer = Color(0xFFE6E6E6),
    onSecondaryContainer = Color(0xFF161616),
    tertiary = Color(0xFF4A4A4A),
    onTertiary = Color(0xFFFFFFFF),
    tertiaryContainer = Color(0xFFE0E0E0),
    onTertiaryContainer = Color(0xFF161616),
    background = Color(0xFFFAFAFA),
    onBackground = Color(0xFF161616),
    surface = Color(0xFFFAFAFA),
    onSurface = Color(0xFF161616),
    surfaceVariant = Color(0xFFE4E4E4),
    onSurfaceVariant = Color(0xFF5C5C5C),
    surfaceTint = Color(0xFF36383A),
    inverseSurface = Color(0xFF2E2E2E),
    inverseOnSurface = Color(0xFFF2F2F2),
    error = Color(0xFFBA1A1A),
    onError = Color(0xFFFFFFFF),
    errorContainer = Color(0xFFFFDAD6),
    onErrorContainer = Color(0xFF410002),
    outline = Color(0xFF7A7A7A),
    outlineVariant = Color(0xFFD9D9D9),
    scrim = Color(0xFF000000),
    surfaceBright = Color(0xFFFAFAFA),
    surfaceDim = Color(0xFFDADADA),
    surfaceContainerLowest = Color(0xFFFFFFFF),
    surfaceContainerLow = Color(0xFFF5F5F5),
    surfaceContainer = Color(0xFFEFEFEF),
    surfaceContainerHigh = Color(0xFFE9E9E9),
    surfaceContainerHighest = Color(0xFFE4E4E4)
)

internal val MonoDark: ColorScheme = darkColorScheme(
    primary = Color(0xFFD6D6D6),
    onPrimary = Color(0xFF1A1A1A),
    primaryContainer = Color(0xFF3A3A3A),
    onPrimaryContainer = Color(0xFFEDEDED),
    inversePrimary = Color(0xFF36383A),
    secondary = Color(0xFFBDBDBD),
    onSecondary = Color(0xFF1A1A1A),
    secondaryContainer = Color(0xFF3A3A3A),
    onSecondaryContainer = Color(0xFFEDEDED),
    tertiary = Color(0xFFC4C4C4),
    onTertiary = Color(0xFF1A1A1A),
    tertiaryContainer = Color(0xFF404040),
    onTertiaryContainer = Color(0xFFEDEDED),
    background = Color(0xFF141414),
    onBackground = Color(0xFFEDEDED),
    surface = Color(0xFF141414),
    onSurface = Color(0xFFEDEDED),
    surfaceVariant = Color(0xFF353535),
    onSurfaceVariant = Color(0xFFB4B4B4),
    surfaceTint = Color(0xFFD6D6D6),
    inverseSurface = Color(0xFFEDEDED),
    inverseOnSurface = Color(0xFF2A2A2A),
    error = Color(0xFFFFB4AB),
    onError = Color(0xFF690005),
    errorContainer = Color(0xFF8C1D18),
    onErrorContainer = Color(0xFFFFDAD6),
    outline = Color(0xFF8C8C8C),
    outlineVariant = Color(0xFF3A3A3A),
    scrim = Color(0xFF000000),
    surfaceBright = Color(0xFF3A3A3A),
    surfaceDim = Color(0xFF141414),
    surfaceContainerLowest = Color(0xFF0F0F0F),
    surfaceContainerLow = Color(0xFF1C1C1C),
    surfaceContainer = Color(0xFF202020),
    surfaceContainerHigh = Color(0xFF2A2A2A),
    surfaceContainerHighest = Color(0xFF353535)
)
