package myoshu.turns

import myoshu.ogs.ActiveGame
import org.junit.Assert.assertEquals
import org.junit.Test

class TurnTrackerTest {
    private val me = 1L

    private fun game(id: Long, toMove: Long?, inPlay: Boolean = true) = ActiveGame(id, inPlay, toMove, me, 2, "me", "them")

    @Test
    fun `a game that becomes my move is notified once`() {
        val first = TurnTracker.changes(me, listOf(game(7, toMove = me)), mineBefore = emptySet())
        assertEquals(mapOf(7L to "them"), first.newlyMine)

        val second = TurnTracker.changes(me, listOf(game(7, toMove = me)), mineBefore = first.mineNow)
        assertEquals(emptyMap<Long, String>(), second.newlyMine)
    }

    @Test
    fun `a game I have moved in loses its notification`() {
        val changes = TurnTracker.changes(me, listOf(game(7, toMove = 2)), mineBefore = setOf(7L))
        assertEquals(setOf(7L), changes.noLongerMine)
        assertEquals(emptySet<Long>(), changes.mineNow)
    }

    @Test
    fun `games being scored, or with nobody to move, are not mine to play`() {
        val changes = TurnTracker.changes(me, listOf(game(7, toMove = me, inPlay = false), game(8, toMove = null)), mineBefore = emptySet())
        assertEquals(emptySet<Long>(), changes.mineNow)
    }

    @Test
    fun `a finished game drops out of the set`() {
        val changes = TurnTracker.changes(me, emptyList(), mineBefore = setOf(7L))
        assertEquals(setOf(7L), changes.noLongerMine)
    }
}
