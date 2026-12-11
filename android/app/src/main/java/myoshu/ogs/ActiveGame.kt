package myoshu.ogs

import org.json.JSONObject

/** One of my unfinished games, with just what the background check needs. */
data class ActiveGame(
    val id: Long,
    val inPlay: Boolean,
    /** Null when OGS didn't say. */
    val playerToMove: Long?,
    val blackId: Long,
    val whiteId: Long,
    val blackName: String,
    val whiteName: String
) {
    fun opponentOf(playerId: Long): String = if (blackId == playerId) whiteName else blackName
}

/**
 * The active_games of /api/v1/ui/overview. OGS puts the player to move and the phase either on
 * the game or inside its "json" field, so both are read. Entries without an id are skipped.
 */
fun parseActiveGames(overview: JSONObject): List<ActiveGame> {
    val games = overview.optJSONArray("active_games") ?: return emptyList()
    return (0 until games.length()).mapNotNull { index ->
        val game = games.optJSONObject(index) ?: return@mapNotNull null
        val id = game.longOrNull("id") ?: return@mapNotNull null
        val details = game.optJSONObject("json")
        val phase = game.optString("phase").ifEmpty { details?.optString("phase").orEmpty() }
        val black = game.optJSONObject("black")
        val white = game.optJSONObject("white")
        ActiveGame(
            id = id,
            inPlay = phase.isEmpty() || phase == "play",
            playerToMove = game.longOrNull("player_to_move")
                ?: details?.optJSONObject("clock")?.longOrNull("current_player")
                ?: details?.longOrNull("player_to_move"),
            blackId = black?.longOrNull("id") ?: 0L,
            whiteId = white?.longOrNull("id") ?: 0L,
            blackName = black?.optString("username").orEmpty(),
            whiteName = white?.optString("username").orEmpty()
        )
    }
}

private fun JSONObject.longOrNull(key: String): Long? = if (has(key) && !isNull(key)) optLong(key) else null
