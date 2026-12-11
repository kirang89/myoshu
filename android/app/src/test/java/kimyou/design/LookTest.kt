package kimyou.design

import androidx.compose.ui.graphics.luminance
import org.junit.Assert.assertTrue
import org.junit.Test

class LookTest {
    @Test
    fun `text reads at 4_5 to 1 on every surface, light and dark`() {
        val faint = looks().flatMap { (name, look) ->
            val scheme = look.scheme
            val texts = mapOf(
                "onSurface" to scheme.onSurface,
                "onSurfaceVariant" to scheme.onSurfaceVariant,
                "primary" to scheme.primary,
                "error" to scheme.error,
                "win" to look.win,
                "loss" to look.loss
            )
            val surfaces = mapOf(
                "surface" to scheme.surface,
                "surfaceContainer" to scheme.surfaceContainer,
                "surfaceContainerHighest" to scheme.surfaceContainerHighest
            )
            texts.flatMap { (role, text) ->
                surfaces.mapNotNull { (surfaceName, surface) ->
                    val ratio = contrast(text, surface)
                    if (ratio < 4.5f) "$name $role on $surfaceName: $ratio" else null
                }
            }
        }
        assertTrue(faint.joinToString("\n"), faint.isEmpty())
    }

    @Test
    fun `dark is dark and light is light`() {
        for (palette in Palette.entries) {
            assertTrue("$palette dark", palette.look(dark = true).scheme.surface.luminance() < 0.5f)
            assertTrue("$palette light", palette.look(dark = false).scheme.surface.luminance() > 0.5f)
        }
    }

    @Test
    fun `filled buttons' labels read at 4_5 to 1`() {
        val faint = looks().mapNotNull { (name, look) ->
            val ratio = contrast(look.scheme.onPrimary, look.scheme.primary)
            if (ratio < 4.5f) "$name: $ratio" else null
        }
        assertTrue(faint.joinToString("\n"), faint.isEmpty())
    }

    private fun looks() = Palette.entries.flatMap { palette ->
        listOf(false, true).map { dark -> "$palette ${if (dark) "dark" else "light"}" to palette.look(dark) }
    }
}
