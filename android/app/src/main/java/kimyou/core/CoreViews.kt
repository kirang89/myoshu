package kimyou.core

import org.json.JSONArray
import org.json.JSONObject

// The core's views and intents (core/src/screens/views.ts) as Kotlin types, and their JSON. The
// core decides everything; the native UI draws these and sends intents back. Keep the two files
// in step: a property test in the core checks its views survive JSON, and CoreViewsTest checks
// this side reads them.

enum class StoneColor { BLACK, WHITE }

/** My games, the ones waiting on me first, and my open challenges. */
data class GamesView(
    val loading: Boolean,
    val message: String,
    val games: List<GameListEntry>,
    val waiting: List<WaitingChallenge> = emptyList()
)

/** One of my open challenges, waiting for an opponent. */
data class WaitingChallenge(val challengeId: Long, val title: String, val details: String, val withdraw: Confirmation)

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

/** Open challenges to accept: the New game screen. */
data class NewGameView(
    val loading: Boolean,
    val message: String,
    val filters: List<FilterChip>,
    val challenges: List<OpenChallengeEntry>,
    /** The challenge being accepted while OGS answers. */
    val accepting: Long?,
    /** The game an accepted challenge started, to open in place of this screen. */
    val started: Long?
)

data class FilterChip(val id: String, val label: String, val on: Boolean)

data class OpenChallengeEntry(
    val challengeId: Long,
    val opponent: String,
    val rank: String,
    /** Null when OGS picks colours at the start. */
    val myColor: StoneColor?,
    val details: String,
    val confirm: Confirmation
)

sealed interface NewGameIntent {
    data class ToggleFilter(val filter: String) : NewGameIntent

    data class Accept(val challengeId: Long) : NewGameIntent
}

/** The challenge form, field by field: the core decides the fields, their options and which are locked. */
data class CreateChallengeView(
    val fields: List<FormField>,
    val more: List<FormField>,
    val moreSummary: String,
    val postLabel: String,
    val posting: Boolean,
    val message: String,
    /** The challenge is posted: go back to the games list. */
    val posted: Boolean
)

sealed interface FormField {
    val id: String

    data class Choice(
        override val id: String,
        val label: String,
        val note: String,
        val style: ChoiceStyle,
        val options: List<ChoiceOption>,
        val selected: String,
        val enabled: Boolean
    ) : FormField

    data class Switch(override val id: String, val label: String, val note: String, val on: Boolean) : FormField

    data class Text(override val id: String, val label: String, val text: String, val placeholder: String) : FormField
}

enum class ChoiceStyle { SEGMENTED, CHIPS, MENU }

data class ChoiceOption(val value: String, val label: String)

sealed interface CreateChallengeIntent {
    data class Choose(val field: String, val value: String) : CreateChallengeIntent

    data class Switch(val field: String, val on: Boolean) : CreateChallengeIntent

    data class Type(val field: String, val text: String) : CreateChallengeIntent

    data object Post : CreateChallengeIntent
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
        games = json.optJSONArray("games").objects().mapNotNull(::gameListEntry),
        waiting = json.optJSONArray("waiting").objects().map {
            WaitingChallenge(
                it.optLong("challengeId"),
                it.optString("title"),
                it.optString("details"),
                confirmation(it.optJSONObject("withdraw"))
            )
        }
    )

    fun withdraw(challengeId: Long): JSONObject = JSONObject().put("type", "withdraw").put("challengeId", challengeId)

    fun newGameView(json: JSONObject) = NewGameView(
        loading = json.optBoolean("loading"),
        message = json.optString("message"),
        filters = json.optJSONArray("filters").objects().map { FilterChip(it.optString("id"), it.optString("label"), it.optBoolean("on")) },
        challenges = json.optJSONArray("challenges").objects().map {
            OpenChallengeEntry(
                challengeId = it.optLong("challengeId"),
                opponent = it.optString("opponent"),
                rank = it.optString("rank"),
                myColor = color(it.optString("myColor")),
                details = it.optString("details"),
                confirm = confirmation(it.optJSONObject("confirm"))
            )
        },
        accepting = optionalLong(json, "accepting"),
        started = optionalLong(json, "started")
    )

    fun intent(intent: NewGameIntent): JSONObject = when (intent) {
        is NewGameIntent.ToggleFilter -> JSONObject().put("type", "toggle-filter").put("filter", intent.filter)
        is NewGameIntent.Accept -> JSONObject().put("type", "accept").put("challengeId", intent.challengeId)
    }

    fun createChallengeView(json: JSONObject) = CreateChallengeView(
        fields = json.optJSONArray("fields").objects().mapNotNull(::formField),
        more = json.optJSONArray("more").objects().mapNotNull(::formField),
        moreSummary = json.optString("moreSummary"),
        postLabel = json.optString("postLabel"),
        posting = json.optBoolean("posting"),
        message = json.optString("message"),
        posted = json.optBoolean("posted")
    )

    fun intent(intent: CreateChallengeIntent): JSONObject = when (intent) {
        is CreateChallengeIntent.Choose -> JSONObject().put("type", "choose").put("field", intent.field).put("value", intent.value)
        is CreateChallengeIntent.Switch -> JSONObject().put("type", "switch").put("field", intent.field).put("on", intent.on)
        is CreateChallengeIntent.Type -> JSONObject().put("type", "type").put("field", intent.field).put("text", intent.text)
        CreateChallengeIntent.Post -> JSONObject().put("type", "post")
    }

    /** Null for a kind of field this app doesn't know, so a newer core can't break an older app. */
    private fun formField(json: JSONObject): FormField? {
        val id = json.optString("id")
        return when (json.optString("kind")) {
            "choice" -> FormField.Choice(
                id = id,
                label = json.optString("label"),
                note = json.optString("note"),
                style = when (json.optString("style")) {
                    "segmented" -> ChoiceStyle.SEGMENTED
                    "chips" -> ChoiceStyle.CHIPS
                    else -> ChoiceStyle.MENU
                },
                options = json.optJSONArray("options").objects().map { ChoiceOption(it.optString("value"), it.optString("label")) },
                selected = json.optString("selected"),
                enabled = json.optBoolean("enabled", true)
            )

            "switch" -> FormField.Switch(id, json.optString("label"), json.optString("note"), json.optBoolean("on"))

            "text" -> FormField.Text(id, json.optString("label"), json.optString("text"), json.optString("placeholder"))

            else -> null
        }
    }

    private fun confirmation(json: JSONObject?) =
        Confirmation(json?.optString("title").orEmpty(), json?.optString("text").orEmpty(), json?.optString("confirmLabel").orEmpty())

    private fun optionalLong(json: JSONObject, key: String): Long? = if (json.isNull(key)) null else json.optLong(key)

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
