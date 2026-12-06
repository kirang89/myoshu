package kimyou.ogs

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class ActiveGameTest {
    private fun overview(vararg games: String) = JSONObject("""{"active_games": [${games.joinToString()}]}""")

    private val players = """"black": {"id": 1, "username": "me"}, "white": {"id": 2, "username": "them"}"""

    @Test
    fun `reads the player to move from the game`() {
        val games = parseActiveGames(overview("""{"id": 7, "phase": "play", "player_to_move": 1, $players}"""))
        assertEquals(listOf(ActiveGame(7, true, 1L, 1, 2, "me", "them")), games)
    }

    @Test
    fun `falls back to the clock inside json for the player to move`() {
        val games = parseActiveGames(overview("""{"id": 7, $players, "json": {"phase": "play", "clock": {"current_player": 2}}}"""))
        assertEquals(2L, games.single().playerToMove)
    }

    @Test
    fun `a game being scored is not in play`() {
        val games = parseActiveGames(overview("""{"id": 7, "phase": "stone removal", "player_to_move": 1, $players}"""))
        assertFalse(games.single().inPlay)
    }

    @Test
    fun `skips entries without an id, and copes with no games at all`() {
        assertTrue(parseActiveGames(overview("""{"phase": "play"}""")).isEmpty())
        assertTrue(parseActiveGames(JSONObject("{}")).isEmpty())
    }

    @Test
    fun `the opponent is whoever I am not`() {
        val game = ActiveGame(7, true, 1L, blackId = 1, whiteId = 2, blackName = "me", whiteName = "them")
        assertEquals("them", game.opponentOf(1))
        assertEquals("me", game.opponentOf(2))
    }
}
