package kimyou.core

import org.json.JSONArray
import org.json.JSONObject

// The core's views and intents (core/src/screens/views.ts) as Kotlin types, and their JSON. The
// core decides everything; the native UI draws these and sends intents back. Keep the two files
// in step: a property test in the core checks its views survive JSON, and CoreViewsTest checks
// this side reads them.

enum class StoneColor { BLACK, WHITE }

/** My games, the ones waiting on me first. */
data class GamesView(val loading: Boolean, val message: String, val games: List<GameListEntry>)

data class GameListEntry(val gameId: Long, val name: String, val opponent: String, val myColor: StoneColor, val size: Int, val turn: Turn)

enum class Turn { MINE, THEIRS, SCORING }

/** One game, minus the board, which the WebView draws itself. */
data class GameView(
    val gameId: Long,
    val black: PlayerLine,
    val white: PlayerLine,
    /** Null when watching. */
    val myColor: StoneColor?,
    /** False until the game has loaded, or when it can't be shown (the message says why). */
    val loaded: Boolean,
    val navigation: MoveNavigation?,
    val message: String,
    val actions: List<ActionButton>
) {
    fun player(color: StoneColor): PlayerLine = if (color == StoneColor.BLACK) black else white
}

data class PlayerLine(val name: String, val clock: String, val toMove: Boolean)

/** The board shows the position after [shown] of [latest] moves. */
data class MoveNavigation(val shown: Int, val latest: Int) {
    val canGoBack: Boolean get() = shown > 0
    val canGoForward: Boolean get() = shown < latest
}

enum class GameAction(val wire: String) {
    SUBMIT("submit"),
    CANCEL("cancel"),
    PASS("pass"),
    RESIGN("resign"),
    ACCEPT_SCORE("accept-score"),
    RESUME_PLAY("resume-play")
}

data class ActionButton(
    val action: GameAction,
    val label: String,
    val confirm: Confirmation?,
    val primary: Boolean,
    val destructive: Boolean
)

/** What to ask before an action that can't be taken back. */
data class Confirmation(val title: String, val text: String, val confirmLabel: String)

/** What the person did, outside the board (taps on the board go to the core from the WebView). */
sealed interface GameIntent {
    data class Press(val action: GameAction) : GameIntent

    data class ShowMove(val move: Int) : GameIntent
}

/** Goban's board styles. */
enum class BoardStyle(val wire: String) {
    CLASSIC("classic"),
    REALISTIC("realistic")
}

/**
 * How the board looks: Goban's style, and whether the app around it is dark. The board is drawn
 * over the app's own surface, so its coordinates and marks follow the app's theme.
 */
data class BoardLook(val style: BoardStyle, val dark: Boolean)

internal object CoreJson {
    fun look(look: BoardLook): JSONObject = JSONObject().put("style", look.style.wire).put("dark", look.dark)

    fun gamesView(json: JSONObject) = GamesView(
        loading = json.optBoolean("loading"),
        message = json.optString("message"),
        games = json.optJSONArray("games").objects().mapNotNull(::gameListEntry)
    )

    fun gameView(json: JSONObject): GameView {
        val players = json.optJSONObject("players")
        return GameView(
            gameId = json.optLong("gameId"),
            black = playerLine(players?.optJSONObject("black")),
            white = playerLine(players?.optJSONObject("white")),
            myColor = color(json.optString("myColor")),
            loaded = json.optBoolean("loaded"),
            navigation = json.optJSONObject("navigation")?.let { MoveNavigation(it.optInt("shown"), it.optInt("latest")) },
            message = json.optString("message"),
            actions = json.optJSONArray("actions").objects().mapNotNull(::actionButton)
        )
    }

    fun intent(intent: GameIntent): JSONObject = when (intent) {
        is GameIntent.Press -> JSONObject().put("type", intent.action.wire)
        is GameIntent.ShowMove -> JSONObject().put("type", "show-move").put("move", intent.move)
    }

    private fun gameListEntry(json: JSONObject): GameListEntry? {
        val myColor = color(json.optString("myColor")) ?: return null
        return GameListEntry(
            gameId = json.optLong("gameId"),
            name = json.optString("name"),
            opponent = json.optString("opponent"),
            myColor = myColor,
            size = json.optInt("size"),
            turn = when (json.optString("turn")) {
                "mine" -> Turn.MINE
                "scoring" -> Turn.SCORING
                else -> Turn.THEIRS
            }
        )
    }

    private fun playerLine(json: JSONObject?) = PlayerLine(
        name = json?.optString("name").orEmpty(),
        clock = json?.optString("clock").orEmpty(),
        toMove = json?.optBoolean("toMove") ?: false
    )

    /** Null for an action this app doesn't know, so a newer core can't break an older app. */
    private fun actionButton(json: JSONObject): ActionButton? {
        val action = GameAction.entries.firstOrNull { it.wire == json.optString("action") } ?: return null
        return ActionButton(
            action = action,
            label = json.optString("label"),
            confirm = json.optJSONObject("confirm")?.let {
                Confirmation(it.optString("title"), it.optString("text"), it.optString("confirmLabel"))
            },
            primary = json.optBoolean("primary"),
            destructive = json.optBoolean("destructive")
        )
    }

    private fun color(value: String): StoneColor? = when (value) {
        "black" -> StoneColor.BLACK
        "white" -> StoneColor.WHITE
        else -> null
    }

    private fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).mapNotNull(::optJSONObject)
}
