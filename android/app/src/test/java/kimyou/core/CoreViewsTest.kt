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
                {"loading": false, "message": "", "finishedTotal": 20,
                 "games": [{"gameId": 3, "name": "Friendly", "opponent": "them", "myColor": "white", "size": 19, "turn": "scoring"},
                           {"gameId": 4, "name": "", "opponent": "you", "myColor": "black", "size": 9, "turn": "mine",
                            "moveNumber": 87, "clock": "9 h left", "urgent": true}]}
                """
            )
        )
        assertEquals(
            listOf(
                GameListEntry(3, "Friendly", "them", StoneColor.WHITE, 19, Turn.SCORING),
                GameListEntry(4, "", "you", StoneColor.BLACK, 9, Turn.MINE, moveNumber = 87, clock = "9 h left", urgent = true)
            ),
            view.games
        )
        assertEquals(20, view.finishedTotal)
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

    @Test
    fun `reads my waiting challenges on the games view`() {
        val view = CoreJson.gamesView(
            JSONObject(
                """
                {"loading": false, "message": "", "games": [],
                 "waiting": [{"challengeId": 5, "title": "19×19 · Ranked", "details": "3 days + 1 day · Any rank",
                              "withdraw": {"title": "Withdraw this challenge?", "text": "It comes off OGS.", "confirmLabel": "Withdraw"}}]}
                """
            )
        )
        assertEquals(
            WaitingChallenge(
                5,
                "19×19 · Ranked",
                "3 days + 1 day · Any rank",
                Confirmation("Withdraw this challenge?", "It comes off OGS.", "Withdraw")
            ),
            view.waiting.single()
        )
        assertJson("""{"type":"withdraw","challengeId":5}""", CoreJson.withdraw(5))
    }

    @Test
    fun `reads the open challenges, and a game started by accepting one`() {
        val view = CoreJson.newGameView(
            JSONObject(
                """
                {"loading": false, "message": "", "accepting": null, "started": 1001,
                 "filters": [{"id": "size-9", "label": "9×9", "on": false}],
                 "challenges": [
                   {"challengeId": 1, "opponent": "them", "rank": "4k", "myColor": "black", "details": "19×19 · Ranked",
                    "confirm": {"title": "Play them?", "text": "19×19", "confirmLabel": "Play"}},
                   {"challengeId": 2, "opponent": "other", "rank": "1d", "myColor": null, "details": "9×9",
                    "confirm": {"title": "Play other?", "text": "9×9", "confirmLabel": "Play"}}
                 ]}
                """
            )
        )
        assertEquals(listOf(FilterChip("size-9", "9×9", false)), view.filters)
        assertEquals(StoneColor.BLACK, view.challenges[0].myColor)
        assertNull(view.challenges[1].myColor)
        assertNull(view.accepting)
        assertEquals(1001L, view.started)
        assertJson("""{"type":"accept","challengeId":2}""", CoreJson.intent(NewGameIntent.Accept(2)))
    }

    @Test
    fun `reads the challenge form, leaving out kinds of field it doesn't know`() {
        val view = CoreJson.createChallengeView(
            JSONObject(
                """
                {"postLabel": "Create", "posting": false, "message": "", "posted": false,
                 "fields": [
                   {"kind": "choice", "id": "size", "label": "Board", "note": "", "style": "segmented", "selected": "19", "enabled": true,
                    "options": [{"value": "9", "label": "9×9"}, {"value": "19", "label": "19×19"}]},
                   {"kind": "switch", "id": "ranked", "label": "Ranked", "note": "Counts", "on": true},
                   {"kind": "slider", "id": "future"}
                 ],
                 "more": [
                   {"kind": "choice", "id": "komi", "label": "Komi", "note": "Automatic in ranked games", "style": "menu", "selected": "automatic", "enabled": false,
                    "options": [{"value": "automatic", "label": "Automatic"}]},
                   {"kind": "text", "id": "name", "label": "Name", "text": "", "placeholder": "Friendly Match"}
                 ]}
                """
            )
        )
        assertEquals(listOf("size", "ranked"), view.fields.map { it.id })
        val size = view.fields[0] as FormField.Choice
        assertEquals(ChoiceStyle.SEGMENTED, size.style)
        assertEquals("19", size.selected)
        assertFalse((view.more[0] as FormField.Choice).enabled)
        assertEquals("Friendly Match", (view.more[1] as FormField.Text).placeholder)
        assertJson("""{"type":"switch","field":"ranked","on":false}""", CoreJson.intent(CreateChallengeIntent.Switch("ranked", false)))
        assertJson("""{"type":"post"}""", CoreJson.intent(CreateChallengeIntent.Post))
    }

    /** JSON objects compare by content: org.json doesn't keep the order keys were put in. */
    private fun assertJson(expected: String, actual: JSONObject) = assertEquals(JSONObject(expected).toMap(), actual.toMap())

    private fun JSONObject.toMap(): Map<String, String> = keys().asSequence().associateWith { get(it).toString() }

    @Test
    fun `reads a finished game for review`() {
        val view = CoreJson.gameView(
            JSONObject(
                """
                {"gameId": 9, "myColor": "white", "loaded": true, "message": "", "actions": [],
                 "players": {"black": {"name": "them", "clock": "", "toMove": false, "captures": "", "winner": false},
                             "white": {"name": "me", "clock": "", "toMove": false, "captures": "3 captured", "winner": true}},
                 "navigation": {"shown": 40, "latest": 40, "slider": true},
                 "result": {"text": "Won by 6.5", "outcome": "won", "date": "3 Dec"}}
                """
            )
        )
        assertEquals(PlayerLine("me", "", false, "3 captured", true), view.player(StoneColor.WHITE))
        assertEquals(MoveNavigation(40, 40, slider = true), view.navigation)
        assertEquals(GameResultLine("Won by 6.5", Outcome.WON, "3 Dec"), view.result)
    }

    @Test
    fun `reads the chat, grouped by move, and its intents go out as the core reads them`() {
        val chat = CoreJson.gameView(
            JSONObject(
                """
                {"gameId": 9, "chat": {"unread": 2, "open": false, "title": "Chat with them", "empty": "",
                  "about": "About move 12", "canSend": true, "placeholder": "Message them",
                  "moves": [{"move": 12, "label": "Move 12 · 3 Dec", "shown": true,
                             "messages": [{"id": "a", "text": "Hi", "mine": false}, {"id": "b", "text": "Hello", "mine": true}]}]}}
                """
            )
        ).chat
        assertEquals(
            GameChat(
                unread = 2,
                open = false,
                title = "Chat with them",
                moves = listOf(ChatMove(12, "Move 12 · 3 Dec", true, listOf(ChatLine("a", "Hi", false), ChatLine("b", "Hello", true)))),
                empty = "",
                about = "About move 12",
                canSend = true,
                placeholder = "Message them"
            ),
            chat
        )
        assertNull(CoreJson.gameView(JSONObject("""{"gameId": 1, "chat": null}""")).chat)
        assertJson("""{"type":"open-chat"}""", CoreJson.intent(GameIntent.OpenChat))
        assertJson("""{"type":"close-chat"}""", CoreJson.intent(GameIntent.CloseChat))
        assertJson("""{"type":"send-chat","text":"Good game"}""", CoreJson.intent(GameIntent.SendChat("Good game")))
    }

    @Test
    fun `a game in play has no result`() {
        assertNull(CoreJson.gameView(JSONObject("""{"gameId": 1, "result": null}""")).result)
    }

    @Test
    fun `reads finished games, on the list and on Past games`() {
        val entry = """{"gameId": 5, "opponent": "them", "myColor": "black", "details": "13×13 · 3 Dec",
            "result": "Lost by resignation", "outcome": "lost", "width": 13, "height": 13}"""
        val games = CoreJson.gamesView(JSONObject("""{"loading": false, "message": "", "games": [], "finished": [$entry]}"""))
        val expected = FinishedGameEntry(5, "them", StoneColor.BLACK, "13×13 · 3 Dec", "Lost by resignation", Outcome.LOST, 13, 13)
        assertEquals(listOf(expected), games.finished)

        val past = PastGamesJson.pastGamesView(
            JSONObject(
                """
                {"loading": false, "message": "", "more": true, "loadingMore": false,
                 "filters": [{"id": "all", "label": "All", "on": true}],
                 "months": [{"title": "December", "games": [$entry]}]}
                """
            )
        )
        assertEquals(listOf(PastGamesMonth("December", listOf(expected))), past.months)
        assertTrue(past.more)
        assertEquals("""{"type":"load-more"}""", PastGamesJson.intent(PastGamesIntent.LoadMore).toString())
    }

    @Test
    fun `reads a profile, as the core makes it from gaman's real OGS answers`() {
        val view = ProfileJson.profileView(
            JSONObject(
                """
                {"loading": false, "message": "",
                 "header": {"name": "gaman", "flag": "\uD83C\uDDEE\uD83C\uDDF3", "avatar": "https://secure.gravatar.com/avatar/x?s=128&d=retro"},
                 "rating": {"title": "5k? · 1562 ± 292", "change": "+62 since 2021", "trend": "up",
                   "ranges": [{"id": "1m", "label": "1M", "on": false}, {"id": "all", "label": "All", "on": true}],
                   "points": [{"x": 0, "y": 0.1, "low": 0, "high": 1}, {"x": 1, "y": 0.9, "low": 0.2, "high": 1}]},
                 "results": {"title": "1 game", "detail": "1 rated · 0 unrated",
                   "rated": {"winRate": "100%", "winRateLabel": "of rated games won", "won": "1 won", "lost": "0 lost",
                     "wonSquares": 100, "lostSquares": 0, "coloursTitle": "With each colour", "coloursDetail": "black 100% · white –",
                     "colours": [{"color": "black", "won": "1", "lost": "0", "wonLength": 1, "lostLength": 0},
                                 {"color": "white", "won": "0", "lost": "0", "wonLength": 0, "lostLength": 0}],
                     "endingsTitle": "How games end",
                     "endings": [{"label": "Resign", "count": "1", "wonShare": 1, "lostShare": 0}]}},
                 "opponents": {"title": "Opponents", "detail": "by rank", "buckets": [{"label": "12k", "height": 1}],
                   "you": {"x": 0.86, "label": "you · 5k?"}, "dots": [{"x": 0.1, "y": 0.5, "won": true}],
                   "weaker": "weaker", "stronger": "stronger", "legendWon": "won above the line", "legendLost": "lost below",
                   "legendBars": "bars: games at each rank"},
                 "calendar": {"title": "This year", "detail": "No rated games", "days": [0, 0, -1], "start": "Dec 2025", "end": "Dec 2026"}}
                """
            )
        )
        assertEquals(ProfileHeader("gaman", "\uD83C\uDDEE\uD83C\uDDF3", "https://secure.gravatar.com/avatar/x?s=128&d=retro"), view.header)
        assertEquals(Trend.UP, view.rating?.trend)
        assertEquals(listOf(false, true), view.rating?.ranges?.map { it.on })
        assertEquals(ChartPoint(1f, 0.9f, 0.2f, 1f), view.rating?.points?.last())
        assertEquals(100, view.results?.rated?.wonSquares)
        assertEquals(StoneColor.BLACK, view.results?.rated?.colours?.first()?.color)
        assertEquals(EndingResults("Resign", "1", 1f, 0f), view.results?.rated?.endings?.single())
        assertEquals(0.86f, view.opponents?.youX)
        assertEquals(GameDot(0.1f, 0.5f, true), view.opponents?.dots?.single())
        assertEquals(listOf(0, 0, -1), view.calendar?.days)
    }

    @Test
    fun `a profile still loading has a header at most, and its intents are the core's`() {
        val view = ProfileJson.profileView(
            JSONObject(
                """{"loading": true, "message": "", "header": null, "rating": null, "results": null, "opponents": null, "calendar": null}"""
            )
        )
        assertTrue(view.loading)
        assertNull(view.header)
        assertNull(view.rating)
        val range = ProfileJson.intent(ProfileIntent.Range("3m"))
        assertEquals("range", range.getString("type"))
        assertEquals("3m", range.getString("range"))
        assertEquals("""{"type":"refresh"}""", ProfileJson.intent(ProfileIntent.Refresh).toString())
    }

    @Test
    fun `reads a review in full, with the names views ts gives it`() {
        val view = CoreJson.gameView(JSONObject(FULL_REVIEW))
        assertEquals(BoardPlace(0.25f, 0.75f), view.markingAt)
        assertEquals(
            ReviewView(
                label = "40 + 2",
                sublabel = "variation",
                spoken = "Variation from move 40, move 2",
                canGoBack = true,
                canGoForward = false,
                lines = LineSwitcher(
                    "Move 40",
                    listOf(LineChoice("A", "J1", StoneColor.WHITE, true), LineChoice("B", "C3", StoneColor.BLACK, false))
                ),
                variation = VariationChip("From move 40", "Back to move 40"),
                hint = "",
                canUndo = true,
                hasTree = true,
                note = NoteView(
                    "slack",
                    RatingChoice("bad", "?", "Bad"),
                    "Note on variation 40 + 2",
                    "Add a note or rating",
                    "What happened here?"
                ),
                ratings = listOf(RatingChoice("good", "!", "Good")),
                markers = listOf(SliderMarker(40, "1 variation", "Move 40: 1 variation", true)),
                chatMoves = listOf(3, 40),
                marking = MarkingView(
                    BoardPoint(2, 6),
                    listOf(MarkOption(MarkKind.TRIANGLE, "Triangle", true), MarkOption(MarkKind.LETTER, "Letter", false)),
                    canRemove = true
                ),
                tree = TreeView(
                    "Game tree",
                    "1 variation · you’re at 40 + 2",
                    rows = 43,
                    columns = 2,
                    nodes = listOf(
                        TreeNode(0, 0, 0, null, null, "", "Start", true, false, "", false, false, true),
                        TreeNode(99, 42, 1, 98, StoneColor.WHITE, "2", "40 + 2", false, true, "?", true, true, true)
                    )
                ),
                notice = "",
                noticeId = 3,
                download = ReviewDownload(true, "1 variation, 1 note, 1 mark", "7-40-a-b-review.sgf")
            ),
            view.review
        )
        val live = CoreJson.gameView(JSONObject("""{"gameId": 1, "review": null, "markingAt": null}"""))
        assertNull(live.review)
        assertNull(live.markingAt)
    }

    @Test
    fun `sends every review intent as views ts names it`() {
        val sent = listOf(
            ReviewIntent.Mark(BoardPoint(2, 6), MarkKind.CIRCLE) to """{"type":"mark","point":{"x":2,"y":6},"kind":"circle"}""",
            ReviewIntent.Mark(BoardPoint(0, 1), null) to """{"type":"mark","point":{"x":0,"y":1},"kind":null}""",
            ReviewIntent.CloseMarks to """{"type":"close-marks"}""",
            ReviewIntent.Step(-10) to """{"type":"step","by":-10}""",
            ReviewIntent.ShowNode(99) to """{"type":"show-node","node":99}""",
            ReviewIntent.SwitchLine(1) to """{"type":"switch-line","line":1}""",
            ReviewIntent.LeaveVariation to """{"type":"leave-variation"}""",
            ReviewIntent.SaveNote("slack", "bad") to """{"type":"save-note","text":"slack","rating":"bad"}""",
            ReviewIntent.SaveNote("", null) to """{"type":"save-note","text":"","rating":null}""",
            ReviewIntent.DeleteNode(99) to """{"type":"delete-node","node":99}""",
            ReviewIntent.Undo to """{"type":"undo"}""",
            ReviewIntent.OpenTree to """{"type":"open-tree"}""",
            ReviewIntent.CloseTree to """{"type":"close-tree"}"""
        )
        for ((intent, json) in sent) assertJson(json, CoreJson.intent(intent))
    }
}

/** A game view with every part of a review, as the core sends it (views.ts). */
private val FULL_REVIEW = """
    {"gameId": 7, "markingAt": {"x": 0.25, "y": 0.75},
     "review": {"label": "40 + 2", "sublabel": "variation", "spoken": "Variation from move 40, move 2",
       "canGoBack": true, "canGoForward": false,
       "lines": {"from": "Move 40", "lines": [{"letter": "A", "label": "J1", "color": "white", "selected": true},
                                              {"letter": "B", "label": "C3", "color": "black", "selected": false}]},
       "variation": {"text": "From move 40", "spoken": "Back to move 40"},
       "hint": "", "canUndo": true, "hasTree": true,
       "note": {"text": "slack", "rating": {"rating": "bad", "glyph": "?", "label": "Bad"},
                "title": "Note on variation 40 + 2", "add": "Add a note or rating", "placeholder": "What happened here?"},
       "ratings": [{"rating": "good", "glyph": "!", "label": "Good"}],
       "markers": [{"move": 40, "summary": "1 variation", "tooltip": "Move 40: 1 variation", "shown": true}],
       "chatMoves": [3, 40],
       "marking": {"point": {"x": 2, "y": 6}, "options": [{"kind": "triangle", "label": "Triangle", "on": true},
                                                           {"kind": "letter", "label": "Letter", "on": false}],
                   "canRemove": true},
       "tree": {"title": "Game tree", "subtitle": "1 variation · you’re at 40 + 2", "rows": 43, "columns": 2,
                "nodes": [{"id": 0, "row": 0, "column": 0, "parent": null, "color": null, "number": "", "label": "Start",
                           "trunk": true, "hasNote": false, "rating": "", "hasMarks": false, "current": false, "onPath": true},
                          {"id": 99, "row": 42, "column": 1, "parent": 98, "color": "white", "number": "2", "label": "40 + 2",
                           "trunk": false, "hasNote": true, "rating": "?", "hasMarks": true, "current": true, "onPath": true}]},
       "notice": "", "noticeId": 3,
       "download": {"enabled": true, "summary": "1 variation, 1 note, 1 mark", "fileName": "7-40-a-b-review.sgf"}}}
    
""".trimIndent()
