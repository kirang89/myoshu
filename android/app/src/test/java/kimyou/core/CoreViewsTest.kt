package kimyou.core

import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/** Views as the core's host page sends them (webview/src/native/host.ts). */
class CoreViewsTest {
    @Test
    fun `reads a game view`() {
        val json = JSONObject(
            """
            {"gameId": 7, "myColor": "black", "loaded": true, "message": "Your move.",
             "players": {"black": {"name": "me", "clock": "4:05", "toMove": true}, "white": {"name": "them", "clock": "", "toMove": false}},
             "navigation": {"shown": 12, "latest": 40},
             "actions": [
               {"action": "pass", "label": "Pass", "primary": false, "destructive": false,
                "confirm": {"title": "Pass?", "text": "If your opponent passes too…", "confirmLabel": "Pass"}},
               {"action": "resign", "label": "Resign", "primary": false, "destructive": true, "confirm": null}
             ]}
            """
        )
        val view = CoreJson.gameView(json)
        assertEquals(7L, view.gameId)
        assertEquals(StoneColor.BLACK, view.myColor)
        assertEquals(PlayerLine("me", "4:05", true), view.player(StoneColor.BLACK))
        assertEquals(MoveNavigation(12, 40), view.navigation)
        assertEquals(listOf(GameAction.PASS, GameAction.RESIGN), view.actions.map { it.action })
        assertEquals("Pass", view.actions[0].confirm?.confirmLabel)
        assertTrue(view.actions[1].destructive)
    }

    @Test
    fun `an action this app doesn't know is left out`() {
        val view = CoreJson.gameView(JSONObject("""{"actions": [{"action": "undo", "label": "Undo"}]}"""))
        assertTrue(view.actions.isEmpty())
    }

    @Test
    fun `when watching there's no color, and before loading no navigation`() {
        val view = CoreJson.gameView(JSONObject("""{"gameId": 1, "myColor": null, "navigation": null, "loaded": false}"""))
        assertNull(view.myColor)
        assertNull(view.navigation)
        assertFalse(view.loaded)
    }

    @Test
    fun `reads the games list`() {
        val view = CoreJson.gamesView(
            JSONObject(
                """
                {"loading": false, "message": "",
                 "games": [{"gameId": 3, "name": "Friendly", "opponent": "them", "myColor": "white", "size": 19, "turn": "scoring"}]}
                """
            )
        )
        assertEquals(listOf(GameListEntry(3, "Friendly", "them", StoneColor.WHITE, 19, Turn.SCORING)), view.games)
    }

    @Test
    fun `intents go out as the core reads them`() {
        val press = CoreJson.intent(GameIntent.Press(GameAction.ACCEPT_SCORE))
        assertEquals("accept-score", press.getString("type"))
        assertEquals(1, press.length())
        val show = CoreJson.intent(GameIntent.ShowMove(3))
        assertEquals("show-move", show.getString("type"))
        assertEquals(3, show.getInt("move"))
    }

    @Test
    fun `navigation knows which way it can go`() {
        assertFalse(MoveNavigation(0, 5).canGoBack)
        assertTrue(MoveNavigation(0, 5).canGoForward)
        assertFalse(MoveNavigation(5, 5).canGoForward)
    }

    @Test
    fun `the board's look goes out as the page reads it`() {
        val look = CoreJson.look(BoardLook(BoardStyle.REALISTIC, dark = true))
        assertEquals("realistic", look.getString("style"))
        assertTrue(look.getBoolean("dark"))
    }
}
