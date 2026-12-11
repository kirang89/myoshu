package myoshu.design

import androidx.compose.ui.graphics.Color
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class GlassTest {
    @Test
    fun `blur needs Android 12, cross-window blur on, and battery saver off`() {
        assertTrue(blurAllowed(sdk = 31, crossWindowBlur = true, powerSave = false))
        assertTrue(blurAllowed(sdk = 37, crossWindowBlur = true, powerSave = false))
        assertFalse(blurAllowed(sdk = 30, crossWindowBlur = true, powerSave = false))
        assertFalse(blurAllowed(sdk = 37, crossWindowBlur = false, powerSave = false))
        assertFalse(blurAllowed(sdk = 37, crossWindowBlur = true, powerSave = true))
    }

    @Test
    fun `icons keep 3 to 1 on light glass over pure black, and on dark glass over a blurred bright page`() {
        val faint = Palette.entries.flatMap { palette ->
            listOf(false, true).mapNotNull { dark ->
                val scheme = palette.look(dark).scheme
                val ink = scheme.onSurface
                val look = scheme.glass(ink)
                val behind = if (dark) BLURRED_BRIGHT else Color.Black
                val ratio = contrast(ink, over(look.tint.copy(alpha = look.alpha), behind))
                if (ratio < 3f) "$palette ${if (dark) "dark" else "light"}: $ratio" else null
            }
        }
        assertTrue(faint.joinToString("\n"), faint.isEmpty())
    }

    @Test
    fun `dark glass is thinner than light`() {
        val scheme = Palette.MYOSHU.look(dark = true).scheme
        assertEquals(DARK_GLASS_ALPHA, scheme.glass(scheme.onSurface).alpha, 0.001f)
    }

    @Test
    fun `glass stays as see-through as it can`() {
        // Dark ink on a light tint over black already reads at the starting opacity.
        assertEquals(GLASS_ALPHA, inkOnGlassAlpha(tint = Color(0xFFFEFAF4), ink = Color(0xFF221A14)), 0.001f)
        // A grey tint can't save grey ink: it goes solid.
        assertEquals(1f, inkOnGlassAlpha(tint = Color(0xFF808080), ink = Color(0xFF888888)), 0.001f)
    }

    @Test
    fun `glass over a colour mixes them`() {
        assertEquals(Color(0.5f, 0.5f, 0.5f), over(Color.White.copy(alpha = 0.5f), Color.Black))
        assertEquals(Color.Red, over(Color.Red, Color.Blue))
    }
}
