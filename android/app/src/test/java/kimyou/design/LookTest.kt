package kimyou.design

import androidx.compose.ui.graphics.luminance
import org.junit.Assert.assertTrue
import org.junit.Test

class LookTest {
    @Test
    fun `text reads at 4_5 to 1 on every surface, light and dark`() {
        val faint = listOf(false, true).flatMap { dark ->
            val look = kimyouLook(dark)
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
                surfaces.mapNotNull { (name, surface) ->
                    val ratio = contrast(text, surface)
                    if (ratio < 4.5f) "${if (dark) "dark" else "light"} $role on $name: $ratio" else null
                }
            }
        }
        assertTrue(faint.joinToString("\n"), faint.isEmpty())
    }

    @Test
    fun `dark is dark and light is light`() {
        assertTrue(kimyouLook(dark = true).scheme.surface.luminance() < 0.5f)
        assertTrue(kimyouLook(dark = false).scheme.surface.luminance() > 0.5f)
    }
}
