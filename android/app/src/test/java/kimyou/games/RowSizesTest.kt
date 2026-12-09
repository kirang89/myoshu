package kimyou.games

import kimyou.games.ListSection.FINISHED
import kimyou.games.ListSection.MINE
import kimyou.games.ListSection.THEIRS
import kimyou.games.ListSection.WAITING
import kimyou.games.RowSize.COMPACT
import kimyou.games.RowSize.ROOMY
import kimyou.games.RowSize.STANDARD
import org.junit.Assert.assertEquals
import org.junit.Test

class RowSizesTest {
    private val measures = ListMeasures(heading = 48f, finishedHeading = 56f, gap = 2f)

    /** About what a 1080×2400 phone shows under the expanded app bar. */
    private val phone = 780f

    @Test
    fun `a short list gets roomy rows`() {
        val sizes = rowSizes(mapOf(MINE to 1, THEIRS to 1, FINISHED to 1), phone, measures)
        assertEquals(mapOf(MINE to ROOMY, THEIRS to ROOMY, FINISHED to ROOMY), sizes)
    }

    @Test
    fun `a list that fits as two-line rows keeps them`() {
        val sizes = rowSizes(mapOf(MINE to 3, THEIRS to 2, FINISHED to 3), phone, measures)
        assertEquals(mapOf(MINE to STANDARD, THEIRS to STANDARD, FINISHED to STANDARD), sizes)
    }

    @Test
    fun `a longer list makes the least urgent sections compact first, until it fits`() {
        val sizes = rowSizes(mapOf(MINE to 4, THEIRS to 4, FINISHED to 2), phone, measures)
        assertEquals(mapOf(MINE to STANDARD, THEIRS to COMPACT, FINISHED to COMPACT), sizes)
    }

    @Test
    fun `a list a little too long keeps its sizes, as a short scroll shows the rest`() {
        // Two-line rows for my move need 748, 20 more than there is: within the 24 allowed.
        val sizes = rowSizes(mapOf(MINE to 4, THEIRS to 4, FINISHED to 2), 728f, measures)
        assertEquals(mapOf(MINE to STANDARD, THEIRS to COMPACT, FINISHED to COMPACT), sizes)
        // 30 more than there is is too much.
        assertEquals(COMPACT, rowSizes(mapOf(MINE to 4, THEIRS to 4, FINISHED to 2), 718f, measures)[MINE])
    }

    @Test
    fun `my open challenges go compact before games waiting on the opponent`() {
        val sizes = rowSizes(mapOf(MINE to 3, THEIRS to 1, WAITING to 3, FINISHED to 2), phone, measures)
        assertEquals(mapOf(MINE to STANDARD, THEIRS to STANDARD, WAITING to COMPACT, FINISHED to COMPACT), sizes)
    }

    @Test
    fun `a list too long for any size is all compact`() {
        val sizes = rowSizes(mapOf(MINE to 10, THEIRS to 5, FINISHED to 3), phone, measures)
        assertEquals(mapOf(MINE to COMPACT, THEIRS to COMPACT, FINISHED to COMPACT), sizes)
    }

    @Test
    fun `empty sections are left out`() {
        assertEquals(mapOf(MINE to ROOMY), rowSizes(mapOf(MINE to 1, THEIRS to 0), phone, measures))
    }

    @Test
    fun `the list's height adds headings, rows and gaps`() {
        val counts = mapOf(MINE to 2, FINISHED to 1)
        // 48 + 2 × (72 + 2), then 56 + 1 × (48 + 2).
        assertEquals(302f, listHeight(counts, mapOf(MINE to STANDARD, FINISHED to COMPACT), measures))
    }
}
