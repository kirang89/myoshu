package myoshu.design

import androidx.compose.material3.ColorScheme
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance

/**
 * The theme in one mode: Material's colour scheme, plus the colours for a game won and a game lost,
 * which Material has no roles for. Loss is not the error colour: a lost game isn't a fault, so it's
 * calmer than the error red.
 */
data class Look(val scheme: ColorScheme, val win: Color, val loss: Color)

/**
 * The colour palettes. Light and dark each take one (AppSettings), so the light can be Myoshu's
 * warm paper and the dark monochrome, say. Myoshu's schemes are in Theme.kt, Monochrome's in
 * Monochrome.kt.
 */
enum class Palette { MYOSHU, MONOCHROME }

fun Palette.look(dark: Boolean): Look = when (this) {
    Palette.MYOSHU -> if (dark) Look(WarmDark, WarmWinDark, WarmLossDark) else Look(WarmLight, WarmWinLight, WarmLossLight)

    // No hue but the board's; the result colours stay, as the only way to tell won from lost.
    Palette.MONOCHROME -> if (dark) Look(MonoDark, WarmWinDark, WarmLossDark) else Look(MonoLight, WarmWinLight, WarmLossLight)
}

/**
 * Myoshu's own greens for a game won and reds for a game lost, at 4.5:1 or more on its surfaces;
 * soft when dark, so they sit calmly in charts.
 */
private val WarmWinLight = Color(0xFF2E6B30)
private val WarmWinDark = Color(0xFF9DBF9A)
private val WarmLossLight = Color(0xFFBA1A1A)
private val WarmLossDark = Color(0xFFD9A39B)

private const val LUMINANCE_FLARE = 0.05f

/** WCAG's contrast ratio between two colours, from 1:1 to 21:1. */
internal fun contrast(a: Color, b: Color): Float {
    val (lighter, darker) = listOf(a.luminance(), b.luminance()).sortedDescending()
    return (lighter + LUMINANCE_FLARE) / (darker + LUMINANCE_FLARE)
}
