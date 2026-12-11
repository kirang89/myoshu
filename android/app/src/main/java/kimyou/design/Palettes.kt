package kimyou.design

import androidx.compose.material3.ColorScheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance

/**
 * The app's colour themes. Each has a light and a dark version; Light, Dark or System (ThemeChoice)
 * picks between them. Kimyou's own warm palette is the default; Paper & ink is warm paper with black
 * ink and a vermilion seal, or the reverse when dark; the others are popular editor themes, from
 * their published palettes.
 */
enum class Palette { KIMYOU, PAPER, CATPPUCCIN, ROSE_PINE, GRUVBOX, KANAGAWA }

/**
 * A palette in one mode: Material's colour scheme, plus the colours for a game won and a game lost,
 * which Material has no roles for. Loss is not the error colour: a lost game isn't a fault, so
 * where a palette's error red is loud, the loss colour is calmer.
 */
data class Look(val scheme: ColorScheme, val win: Color, val loss: Color)

fun Palette.look(dark: Boolean): Look = when (this) {
    Palette.KIMYOU -> if (dark) Look(WarmDark, WarmWinDark, WarmLossDark) else Look(WarmLight, WarmWinLight, WarmLossLight)
    Palette.PAPER -> if (dark) Ink else Paper
    Palette.CATPPUCCIN -> if (dark) CatppuccinMacchiato else CatppuccinLatte
    Palette.ROSE_PINE -> if (dark) RosePineMoon else RosePineDawn
    Palette.GRUVBOX -> if (dark) GruvboxDark else GruvboxLight
    Palette.KANAGAWA -> if (dark) KanagawaWave else KanagawaLotus
}

/**
 * Kimyou's own greens for a game won and reds for a game lost, at 4.5:1 or more on its surfaces;
 * soft when dark, so they sit calmly in charts.
 */
private val WarmWinLight = Color(0xFF2E6B30)
private val WarmWinDark = Color(0xFF9DBF9A)
private val WarmLossLight = Color(0xFFBA1A1A)
private val WarmLossDark = Color(0xFFD9A39B)

/**
 * The colours a palette publishes, which a Material scheme is made from. Surfaces run from
 * [Surfaces.lowest] through [Surfaces.base] (the screen) to [Surfaces.high] and [Surfaces.highest]
 * (raised containers): darker to lighter in a dark palette, the other way in a light one.
 */
private class Tones(val surfaces: Surfaces, val inks: Inks, val accents: Accents)

private class Surfaces(val lowest: Long, val base: Long, val high: Long, val highest: Long)

private class Inks(val text: Long, val subtext: Long, val outline: Long, val outlineVariant: Long)

/** [loss] is the palette's red for a game lost: its error red unless that's too loud beside [win]. */
private class Accents(val primary: Long, val secondary: Long, val tertiary: Long, val error: Long, val win: Long, val loss: Long = error)

private val Paper = look(
    dark = false,
    Tones(
        Surfaces(0xFFFFFDF7, 0xFFF7F1E3, 0xFFEDE4D0, 0xFFE3D8C1),
        Inks(0xFF1F1A14, 0xFF5A5046, 0xFF8D8275, 0xFFD6CBB6),
        Accents(0xFFA8402A, 0xFF4A4038, 0xFF3D5A6C, 0xFF9E1B1B, 0xFF3E6B35)
    )
)

private val Ink = look(
    dark = true,
    Tones(
        Surfaces(0xFF0F0D0B, 0xFF171512, 0xFF24211D, 0xFF302C27),
        Inks(0xFFEDE6D6, 0xFFBDB4A3, 0xFF8A8174, 0xFF3E3932),
        Accents(0xFFE58A6E, 0xFFCFC4B0, 0xFF9DB7C7, 0xFFF28B82, 0xFF9CC48F)
    )
)

private val CatppuccinMacchiato = look(
    dark = true,
    Tones(
        Surfaces(0xFF181926, 0xFF24273A, 0xFF363A4F, 0xFF494D64),
        Inks(0xFFCAD3F5, 0xFFB8C0E0, 0xFF8087A2, 0xFF494D64),
        Accents(0xFFC6A0F6, 0xFFB7BDF8, 0xFF8BD5CA, 0xFFED8796, 0xFFA6DA95)
    )
)

private val CatppuccinLatte = look(
    dark = false,
    Tones(
        Surfaces(0xFFFFFFFF, 0xFFEFF1F5, 0xFFE6E9EF, 0xFFDCE0E8),
        Inks(0xFF4C4F69, 0xFF5C5F77, 0xFF8C8FA1, 0xFFCCD0DA),
        Accents(0xFF8839EF, 0xFF7287FD, 0xFF179299, 0xFFD20F39, 0xFF40A02B)
    )
)

private val RosePineMoon = look(
    dark = true,
    Tones(
        Surfaces(0xFF1C1A2C, 0xFF232136, 0xFF393552, 0xFF44415A),
        Inks(0xFFE0DEF4, 0xFF908CAA, 0xFF6E6A86, 0xFF44415A),
        Accents(0xFFC4A7E7, 0xFFEA9A97, 0xFF9CCFD8, 0xFFEB6F92, 0xFF9CCFD8)
    )
)

private val RosePineDawn = look(
    dark = false,
    Tones(
        Surfaces(0xFFFFFAF3, 0xFFFAF4ED, 0xFFF2E9E1, 0xFFDFDAD9),
        Inks(0xFF575279, 0xFF797593, 0xFF9893A5, 0xFFDFDAD9),
        Accents(0xFF907AA9, 0xFFD7827E, 0xFF286983, 0xFFB4637A, 0xFF286983)
    )
)

private val GruvboxDark = look(
    dark = true,
    Tones(
        Surfaces(0xFF1D2021, 0xFF282828, 0xFF3C3836, 0xFF504945),
        Inks(0xFFEBDBB2, 0xFFBDAE93, 0xFF928374, 0xFF504945),
        // Gruvbox's bright red is an alarm; a lost game gets gruvbox-material's softer red.
        Accents(0xFFFE8019, 0xFF83A598, 0xFF8EC07C, 0xFFFB4934, 0xFFB8BB26, loss = 0xFFEA6962)
    )
)

private val GruvboxLight = look(
    dark = false,
    Tones(
        Surfaces(0xFFF9F5D7, 0xFFFBF1C7, 0xFFF2E5BC, 0xFFEBDBB2),
        Inks(0xFF3C3836, 0xFF665C54, 0xFF928374, 0xFFD5C4A1),
        Accents(0xFFAF3A03, 0xFF076678, 0xFF427B58, 0xFF9D0006, 0xFF79740E)
    )
)

private val KanagawaWave = look(
    dark = true,
    Tones(
        Surfaces(0xFF16161D, 0xFF1F1F28, 0xFF2A2A37, 0xFF363646),
        Inks(0xFFDCD7BA, 0xFFC8C093, 0xFF727169, 0xFF54546D),
        Accents(0xFF7E9CD8, 0xFF957FB8, 0xFF7AA89F, 0xFFE46876, 0xFF98BB6C)
    )
)

private val KanagawaLotus = look(
    dark = false,
    Tones(
        Surfaces(0xFFF6F1CF, 0xFFF2ECBC, 0xFFE5DDB0, 0xFFDCD5AC),
        Inks(0xFF545464, 0xFF716E61, 0xFF8A8980, 0xFFD5CEA3),
        Accents(0xFF4D699B, 0xFF624C83, 0xFF597B75, 0xFFC84053, 0xFF6F894E)
    )
)

/** How much of an accent tints the surface to make its container. */
private const val CONTAINER_DARK = 0.32f
private const val CONTAINER_LIGHT = 0.24f

/** Between the screen and the first raised surface, for the low container levels. */
private const val LOW = 0.4f
private const val MIDDLE = 0.7f

/** Text needs 4.5:1 against what it sits on (WCAG AA). */
private const val MIN_CONTRAST = 4.5f
private const val CONTRAST_STEP = 0.05f
private const val LUMINANCE_FLARE = 0.05f

/**
 * A Material scheme from a palette's tones. Colours used as text (secondary text, primary, the
 * error red, the win green) are nudged towards the text colour where a palette's own shade is too faint to read on
 * its background, so every text colour keeps 4.5:1.
 */
private fun look(dark: Boolean, tones: Tones): Look {
    val base = Color(tones.surfaces.base)
    val text = Color(tones.inks.text)
    val lowest = Color(tones.surfaces.lowest)
    val high = Color(tones.surfaces.high)
    val highest = Color(tones.surfaces.highest)

    fun readable(accent: Long) = readableOn(Color(accent), base, toward = text)
    val primary = readable(tones.accents.primary)
    val secondary = readable(tones.accents.secondary)
    val tertiary = readable(tones.accents.tertiary)
    val error = readable(tones.accents.error)
    val tint = if (dark) CONTAINER_DARK else CONTAINER_LIGHT

    fun container(accent: Color) = lerp(base, accent, tint)
    // On a filled accent: the darkest surface in a dark palette, the lightest in a light one.
    val onAccent = lowest
    val scheme = (if (dark) darkColorScheme() else lightColorScheme()).copy(
        primary = primary,
        onPrimary = onAccent,
        primaryContainer = container(primary),
        onPrimaryContainer = text,
        inversePrimary = lerp(primary, text, LOW),
        secondary = secondary,
        onSecondary = onAccent,
        secondaryContainer = container(secondary),
        onSecondaryContainer = text,
        tertiary = tertiary,
        onTertiary = onAccent,
        tertiaryContainer = container(tertiary),
        onTertiaryContainer = text,
        background = base,
        onBackground = text,
        surface = base,
        onSurface = text,
        surfaceVariant = highest,
        onSurfaceVariant = readable(tones.inks.subtext),
        surfaceTint = primary,
        inverseSurface = text,
        inverseOnSurface = base,
        error = error,
        onError = onAccent,
        errorContainer = container(error),
        onErrorContainer = text,
        outline = Color(tones.inks.outline),
        outlineVariant = Color(tones.inks.outlineVariant),
        scrim = Color.Black,
        surfaceBright = if (dark) highest else base,
        surfaceDim = lerp(base, if (dark) lowest else highest, MIDDLE),
        surfaceContainerLowest = lowest,
        surfaceContainerLow = lerp(base, high, LOW),
        surfaceContainer = lerp(base, high, MIDDLE),
        surfaceContainerHigh = high,
        surfaceContainerHighest = highest
    )
    return Look(scheme, readable(tones.accents.win), readable(tones.accents.loss))
}

/** The accent, moved towards [toward] in small steps until it reads at 4.5:1 on the background. */
private fun readableOn(accent: Color, background: Color, toward: Color): Color {
    var colour = accent
    var amount = 0f
    while (contrast(colour, background) < MIN_CONTRAST && amount < 1f) {
        amount += CONTRAST_STEP
        colour = lerp(accent, toward, amount)
    }
    return colour
}

/** WCAG's contrast ratio between two colours, from 1:1 to 21:1. */
internal fun contrast(a: Color, b: Color): Float {
    val (lighter, darker) = listOf(a.luminance(), b.luminance()).sortedDescending()
    return (lighter + LUMINANCE_FLARE) / (darker + LUMINANCE_FLARE)
}
