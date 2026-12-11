package myoshu.turns

import myoshu.ogs.ActiveGame

/** What changed since the last check: games that are newly mine to play, and games that no longer are. */
data class TurnChanges(
    /** Game id to the opponent's name. */
    val newlyMine: Map<Long, String>,
    val noLongerMine: Set<Long>,
    /** Every game that is mine to play now, to remember for the next check. */
    val mineNow: Set<Long>
)

/**
 * Decides which "your move" notifications to show and which to take down. A game is notified
 * once when it becomes mine to play, and its notification goes when I've moved.
 */
object TurnTracker {
    fun changes(me: Long, games: List<ActiveGame>, mineBefore: Set<Long>): TurnChanges {
        val mine = games.filter { it.inPlay && it.playerToMove == me }.associate { it.id to it.opponentOf(me) }
        return TurnChanges(
            newlyMine = mine.filterKeys { it !in mineBefore },
            noLongerMine = mineBefore - mine.keys,
            mineNow = mine.keys
        )
    }
}
