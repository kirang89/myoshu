package kimyou.design

import androidx.compose.material3.ColorScheme
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance

/**
 * The theme in one mode: Material's colour scheme, plus the colours for a game won and a game lost,
 * which Material has no roles for. Loss is not the error colour: a lost game isn't a fault, so it's
 * calmer than the error red.
 */
data class Look(val scheme: ColorScheme, val win: Color, val loss: Color)

/** Kimyou's warm look, light or dark (Theme.kt has the schemes). */
fun kimyouLook(dark: Boolean): Look = if (dark) Look(WarmDark, WarmWinDark, WarmLossDark) else Look(WarmLight, WarmWinLight, WarmLossLight)

/**
 * Kimyou's own greens for a game won and reds for a game lost, at 4.5:1 or more on its surfaces;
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
