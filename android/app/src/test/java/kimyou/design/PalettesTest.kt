package kimyou.design

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import org.junit.Assert.assertTrue
import org.junit.Test

class PalettesTest {
    @Test
    fun `every palette's text reads at 4_5 to 1 on its surfaces`() {
        val faint = Palette.entries.flatMap { palette ->
            listOf(false, true).flatMap { dark ->
                val look = palette.look(dark)
                val scheme = look.scheme
                val texts = mapOf(
                    "onSurface" to scheme.onSurface,
                    "onSurfaceVariant" to scheme.onSurfaceVariant,
                    "primary" to scheme.primary,
                    "error" to scheme.error,
                    "win" to look.win,
                    "loss" to look.loss
                )
                texts.mapNotNull { (role, text) ->
                    val ratio = contrast(text, scheme.surface)
                    if (ratio < 4.5f) "$palette ${if (dark) "dark" else "light"} $role: $ratio" else null
                }
            }
        }
        assertTrue(faint.joinToString("\n"), faint.isEmpty())
    }

    @Test
    fun `dark looks are dark and light looks are light`() {
        for (palette in Palette.entries) {
            assertTrue("$palette dark", palette.look(dark = true).scheme.surface.luminance() < 0.5f)
            assertTrue("$palette light", palette.look(dark = false).scheme.surface.luminance() > 0.5f)
        }
    }

    private fun contrast(a: Color, b: Color): Float {
        val (lighter, darker) = listOf(a.luminance(), b.luminance()).sortedDescending()
        return (lighter + 0.05f) / (darker + 0.05f)
    }
}
