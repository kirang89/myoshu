package kimyou.design

import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class HideOnScrollTest {
    private val hide = HideOnScroll(threshold = 24f)

    @Test
    fun `scrolling towards the end past the threshold hides it`() {
        hide.moved(-10f)
        assertFalse("not yet", hide.hidden)
        hide.moved(-20f)
        assertTrue(hide.hidden)
    }

    @Test
    fun `scrolling back past the threshold shows it`() {
        hide.moved(-40f)
        hide.moved(10f)
        assertTrue("a small move back changes nothing", hide.hidden)
        hide.moved(20f)
        assertFalse(hide.hidden)
    }

    @Test
    fun `jitter under the threshold never hides it`() {
        repeat(10) {
            hide.moved(-20f)
            hide.moved(15f)
        }
        assertFalse(hide.hidden)
    }

    @Test
    fun `running into an end brings it back`() {
        hide.moved(-100f)
        hide.reachedEdge()
        assertFalse(hide.hidden)
        hide.moved(-10f)
        assertFalse("it starts counting again", hide.hidden)
    }
}
