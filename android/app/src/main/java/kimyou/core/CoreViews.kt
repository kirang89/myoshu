package kimyou.core

import org.json.JSONArray
import org.json.JSONObject

// The core's views and intents (core/src/screens/views.ts) as Kotlin types, and their JSON. The
// core decides everything; the native UI draws these and sends intents back. Keep the two files
// in step: a property test in the core checks its views survive JSON, and CoreViewsTest checks
// this side reads them.

enum class StoneColor { BLACK, WHITE }

/** My games, the ones waiting on me first, my open challenges, and my last few finished games. */
data class GamesView(
    val loading: Boolean,
    val message: String,
    /** Over saved data rather than live: "Offline · updated 10:42", for a line under the top bar; "" while live. */
    val offline: String = "",
    val games: List<GameListEntry>,
    val waiting: List<WaitingChallenge> = emptyList(),
    val finished: List<FinishedGameEntry> = emptyList(),
    /** How many finished games there are in all, beyond the few in [finished]. */
    val finishedTotal: Int = finished.size,
    /** Who is signed in, once OGS has said. */
    val account: AccountLine? = null
)

/** The signed-in player, for the account button: their name, and their OGS avatar's URL if they have one. */
data class AccountLine(val name: String, val avatar: String?)

/** Whether I won a finished game; NONE when it counts for no one, or I only watched. */
enum class Outcome {
    WON,
    LOST,
    NONE;

    internal companion object {
        fun of(wire: String): Outcome = when (wire) {
            "won" -> WON
            "lost" -> LOST
            else -> NONE
        }
    }
}

/** One of my finished games, in a list. */
data class FinishedGameEntry(
    val gameId: Long,
    val opponent: String,
    val myColor: StoneColor,
    /** "19×19 · 3 Dec" */
    val details: String,
    /** "Won by 6.5" */
    val result: String,
    val outcome: Outcome,
    /** The board's size, for a picture of it. */
    val width: Int = 19,
    val height: Int = 19
)

/** Every finished game of mine, newest first, grouped by month: the Past games screen. */
data class PastGamesView(
    val loading: Boolean,
    val message: String,
    /** Over saved data rather than live: "Offline · updated 10:42", for a line under the top bar; "" while live. */
    val offline: String = "",
    val filters: List<FilterChip>,
    val months: List<PastGamesMonth>,
    /** Older games are still to load: send [PastGamesIntent.LoadMore] when the end of the list shows. */
    val more: Boolean,
    val loadingMore: Boolean
)

data class PastGamesMonth(val title: String, val games: List<FinishedGameEntry>)

sealed interface PastGamesIntent {
    data class Filter(val filter: String) : PastGamesIntent

    data object LoadMore : PastGamesIntent

    data object Refresh : PastGamesIntent
}

/** One of my open challenges, waiting for an opponent. */
data class WaitingChallenge(val challengeId: Long, val title: String, val details: String, val withdraw: Confirmation)

data class GameListEntry(
    val gameId: Long,
    val name: String,
    val opponent: String,
    val myColor: StoneColor,
    val size: Int,
    val turn: Turn,
    /** How many moves have been played. */
    val moveNumber: Int = 0,
    /** On my move, the time I have left: "9 h left", "Paused"; empty otherwise. */
    val clock: String = "",
    /** On my move, with under 24 hours left. */
    val urgent: Boolean = false
)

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
    /** Over saved data rather than live: "Offline · updated 10:42", for a line under the top bar; "" while live. */
    val offline: String = "",
    val actions: List<ActionButton>,
    /** Once the game is over: how it ended. */
    val result: GameResultLine? = null,
    /** The players' chat; null when watching, or before the game has loaded. */
    val chat: GameChat? = null,
    /** A finished game's review; null while the game is on, or not loaded. */
    val review: ReviewView? = null,
    /** Where the point held for marks is in the board's WebView; null when none is. */
    val markingAt: BoardPlace? = null
) {
    fun player(color: StoneColor): PlayerLine = if (color == StoneColor.BLACK) black else white
}

/**
 * The players' chat: a button with how many messages are new, and a sheet with the conversation,
 * grouped by the move each message was said at, and a field to write in.
 */
data class GameChat(
    /** Messages from my opponent since the chat was last open. */
    val unread: Int,
    /** The sheet is showing. */
    val open: Boolean,
    /** "Chat with hoshimi" */
    val title: String,
    val moves: List<ChatMove>,
    /** What to say while there are no messages yet; "" once there are. */
    val empty: String,
    /** While the board shows an earlier move, what a new message will be about: "About move 23"; else "". */
    val about: String,
    val canSend: Boolean,
    /** For the empty field: "Message hoshimi", or why nothing can be sent now. */
    val placeholder: String
)

/** The messages said at one move, under a heading ("Move 38 · 3 Dec") that shows that move. */
data class ChatMove(val move: Int, val label: String, val shown: Boolean, val messages: List<ChatLine>)

data class ChatLine(val id: String, val text: String, val mine: Boolean)

/** How a game ended: "Won by resignation", on "3 Dec". */
data class GameResultLine(val text: String, val outcome: Outcome, val date: String)

data class PlayerLine(
    val name: String,
    val clock: String,
    val toMove: Boolean,
    /** Once the game is over: "3 captured" by the shown move, or "". */
    val captures: String = "",
    /** Once the game is over: this player won. */
    val winner: Boolean = false
)

/** The board shows the position after [shown] of [latest] moves; [slider] offers a slider too. */
data class MoveNavigation(val shown: Int, val latest: Int, val slider: Boolean = false) {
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

    data object OpenChat : GameIntent

    data object CloseChat : GameIntent

    /** Says this in the chat, about the move the board shows. */
    data class SendChat(val text: String) : GameIntent
}

/** Open challenges to accept: the New game screen. */
data class NewGameView(
    val loading: Boolean,
    val message: String,
    /** Over saved data rather than live: "Offline · updated 10:42", for a line under the top bar; "" while live. */
    val offline: String = "",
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
        offline = json.optString("offline"),
        games = json.optJSONArray("games").objects().mapNotNull(::gameListEntry),
        waiting = json.optJSONArray("waiting").objects().map {
            WaitingChallenge(
                it.optLong("challengeId"),
                it.optString("title"),
                it.optString("details"),
                confirmation(it.optJSONObject("withdraw"))
            )
        },
        finished = json.optJSONArray("finished").objects().mapNotNull(::finishedGameEntry),
        finishedTotal = json.optInt("finishedTotal"),
        account = json.optJSONObject("account")?.let {
            AccountLine(it.optString("name"), if (it.isNull("avatar")) null else it.optString("avatar"))
        }
    )

    fun withdraw(challengeId: Long): JSONObject = JSONObject().put("type", "withdraw").put("challengeId", challengeId)

    fun newGameView(json: JSONObject) = NewGameView(
        loading = json.optBoolean("loading"),
        message = json.optString("message"),
        offline = json.optString("offline"),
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
            navigation = json.optJSONObject("navigation")?.let {
                MoveNavigation(it.optInt("shown"), it.optInt("latest"), it.optBoolean("slider"))
            },
            message = json.optString("message"),
            offline = json.optString("offline"),
            actions = json.optJSONArray("actions").objects().mapNotNull(::actionButton),
            result = json.optJSONObject("result")?.let {
                GameResultLine(it.optString("text"), Outcome.of(it.optString("outcome")), it.optString("date"))
            },
            chat = json.optJSONObject("chat")?.let(::gameChat),
            review = json.optJSONObject("review")?.let(ReviewJson::reviewView),
            markingAt = ReviewJson.place(json.optJSONObject("markingAt"))
        )
    }

    private fun gameChat(json: JSONObject) = GameChat(
        unread = json.optInt("unread"),
        open = json.optBoolean("open"),
        title = json.optString("title"),
        moves = json.optJSONArray("moves").objects().map { move ->
            ChatMove(
                move = move.optInt("move"),
                label = move.optString("label"),
                shown = move.optBoolean("shown"),
                messages = move.optJSONArray("messages").objects().map {
                    ChatLine(it.optString("id"), it.optString("text"), it.optBoolean("mine"))
                }
            )
        },
        empty = json.optString("empty"),
        about = json.optString("about"),
        canSend = json.optBoolean("canSend"),
        placeholder = json.optString("placeholder")
    )

    fun intent(intent: GameIntent): JSONObject = when (intent) {
        is GameIntent.Press -> JSONObject().put("type", intent.action.wire)
        is GameIntent.ShowMove -> JSONObject().put("type", "show-move").put("move", intent.move)
        GameIntent.OpenChat -> JSONObject().put("type", "open-chat")
        GameIntent.CloseChat -> JSONObject().put("type", "close-chat")
        is GameIntent.SendChat -> JSONObject().put("type", "send-chat").put("text", intent.text)
        is ReviewIntent -> ReviewJson.intent(intent)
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
            },
            moveNumber = json.optInt("moveNumber"),
            clock = json.optString("clock"),
            urgent = json.optBoolean("urgent")
        )
    }

    private fun playerLine(json: JSONObject?) = PlayerLine(
        name = json?.optString("name").orEmpty(),
        clock = json?.optString("clock").orEmpty(),
        toMove = json?.optBoolean("toMove") ?: false,
        captures = json?.optString("captures").orEmpty(),
        winner = json?.optBoolean("winner") ?: false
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
}

internal fun color(value: String): StoneColor? = when (value) {
    "black" -> StoneColor.BLACK
    "white" -> StoneColor.WHITE
    else -> null
}

internal fun JSONArray?.objects(): List<JSONObject> = if (this == null) emptyList() else (0 until length()).mapNotNull(::optJSONObject)

/** The Past games screen's view and intents. */
internal object PastGamesJson {
    fun pastGamesView(json: JSONObject) = PastGamesView(
        loading = json.optBoolean("loading"),
        message = json.optString("message"),
        offline = json.optString("offline"),
        filters = json.optJSONArray("filters").objects().map { FilterChip(it.optString("id"), it.optString("label"), it.optBoolean("on")) },
        months = json.optJSONArray("months").objects().map { month ->
            PastGamesMonth(month.optString("title"), month.optJSONArray("games").objects().mapNotNull(::finishedGameEntry))
        },
        more = json.optBoolean("more"),
        loadingMore = json.optBoolean("loadingMore")
    )

    fun intent(intent: PastGamesIntent): JSONObject = when (intent) {
        is PastGamesIntent.Filter -> JSONObject().put("type", "filter").put("filter", intent.filter)
        PastGamesIntent.LoadMore -> JSONObject().put("type", "load-more")
        PastGamesIntent.Refresh -> JSONObject().put("type", "refresh")
    }
}

/** The board size to assume when a core too old to send one doesn't say. */
private const val USUAL_SIZE = 19

private fun finishedGameEntry(json: JSONObject): FinishedGameEntry? {
    val myColor = color(json.optString("myColor")) ?: return null
    return FinishedGameEntry(
        gameId = json.optLong("gameId"),
        opponent = json.optString("opponent"),
        myColor = myColor,
        details = json.optString("details"),
        result = json.optString("result"),
        outcome = Outcome.of(json.optString("outcome")),
        width = json.optInt("width", USUAL_SIZE),
        height = json.optInt("height", USUAL_SIZE)
    )
}

/**
 * A player's profile, every number and position ready to draw: chart positions run from 0 to 1
 * across (and up) each chart. Cards are null until there's something to show.
 */
data class ProfileView(
    /** Fetching from OGS, the first time or to check what's shown. */
    val loading: Boolean,
    /** What went wrong, when there's nothing to show. */
    val message: String,
    /** Over saved data rather than live: "Offline · updated 10:42", for a line under the top bar; "" while live. */
    val offline: String = "",
    val header: ProfileHeader?,
    val rating: RatingCard?,
    val results: ResultsCard?,
    val opponents: OpponentsCard?,
    val calendar: CalendarCard?
)

data class ProfileHeader(val name: String, val flag: String, val avatar: String?)

enum class Trend { UP, DOWN, FLAT }

data class RatingCard(
    /** "7k · 1612 ± 64" */
    val title: String,
    /** "+86 in 3 months" */
    val change: String,
    val trend: Trend,
    /** 1M, 3M, 1Y, All: one is on. */
    val ranges: List<FilterChip>,
    /** Oldest first, the last one now. */
    val points: List<ChartPoint>
)

/** x from 0 to 1 across; y (the rating), low and high (less and plus its deviation) from 0 (bottom) to 1 (top). */
data class ChartPoint(val x: Float, val y: Float, val low: Float, val high: Float)

data class ResultsCard(val title: String, val detail: String, val rated: RatedResults?)

data class RatedResults(
    val winRate: String,
    val winRateLabel: String,
    val won: String,
    val lost: String,
    /** Of a 10×10 grid: wins, then losses; any left are draws. */
    val wonSquares: Int,
    val lostSquares: Int,
    val coloursTitle: String,
    val coloursDetail: String,
    val colours: List<ColourResults>,
    val endingsTitle: String,
    val endings: List<EndingResults>
)

/** Losses to the left of the stone, wins to the right; lengths from 0 to 1 of the room on that side. */
data class ColourResults(val color: StoneColor, val won: String, val lost: String, val wonLength: Float, val lostLength: Float)

/** A ring: how much of it is wins, then losses, from 0 to 1. */
data class EndingResults(val label: String, val count: String, val wonShare: Float, val lostShare: Float)

data class OpponentsCard(
    val title: String,
    val detail: String,
    /** Weakest first. */
    val buckets: List<RankBucket>,
    /** Where my rank falls, from 0 to 1 across. */
    val youX: Float,
    val youLabel: String,
    val dots: List<GameDot>,
    val weaker: String,
    val stronger: String,
    val legendWon: String,
    val legendLost: String,
    val legendBars: String
)

/** [height] from 0 to 1 of the tallest bar. */
data class RankBucket(val label: String, val height: Float)

/** x from 0 to 1 across; y from 0 to 1 away from the line: up for a win, down for a loss. */
data class GameDot(val x: Float, val y: Float, val won: Boolean)

data class CalendarCard(
    val title: String,
    val detail: String,
    /** Week by week, seven days each, Sunday first: -1 for a day to come, else 0 (none) to [CalendarCard.MOST]. */
    val days: List<Int>,
    val start: String,
    val end: String
) {
    companion object {
        const val MOST = 3
    }
}

sealed interface ProfileIntent {
    data class Range(val range: String) : ProfileIntent

    data object Refresh : ProfileIntent
}

/** The Profile screen's view and intents. */
internal object ProfileJson {
    fun profileView(json: JSONObject) = ProfileView(
        loading = json.optBoolean("loading"),
        message = json.optString("message"),
        offline = json.optString("offline"),
        header = json.optJSONObject("header")?.let {
            ProfileHeader(it.optString("name"), it.optString("flag"), if (it.isNull("avatar")) null else it.optString("avatar"))
        },
        rating = json.optJSONObject("rating")?.let(::ratingCard),
        results = json.optJSONObject("results")?.let(::resultsCard),
        opponents = json.optJSONObject("opponents")?.let(::opponentsCard),
        calendar = json.optJSONObject("calendar")?.let {
            CalendarCard(
                title = it.optString("title"),
                detail = it.optString("detail"),
                days = it.optJSONArray("days").ints(),
                start = it.optString("start"),
                end = it.optString("end")
            )
        }
    )

    fun intent(intent: ProfileIntent): JSONObject = when (intent) {
        is ProfileIntent.Range -> JSONObject().put("type", "range").put("range", intent.range)
        ProfileIntent.Refresh -> JSONObject().put("type", "refresh")
    }

    private fun ratingCard(json: JSONObject) = RatingCard(
        title = json.optString("title"),
        change = json.optString("change"),
        trend = when (json.optString("trend")) {
            "up" -> Trend.UP
            "down" -> Trend.DOWN
            else -> Trend.FLAT
        },
        ranges = json.optJSONArray("ranges").objects().map { FilterChip(it.optString("id"), it.optString("label"), it.optBoolean("on")) },
        points = json.optJSONArray("points").objects().map {
            ChartPoint(it.float("x"), it.float("y"), it.float("low"), it.float("high"))
        }
    )

    private fun resultsCard(json: JSONObject) = ResultsCard(
        title = json.optString("title"),
        detail = json.optString("detail"),
        rated = json.optJSONObject("rated")?.let { rated ->
            RatedResults(
                winRate = rated.optString("winRate"),
                winRateLabel = rated.optString("winRateLabel"),
                won = rated.optString("won"),
                lost = rated.optString("lost"),
                wonSquares = rated.optInt("wonSquares"),
                lostSquares = rated.optInt("lostSquares"),
                coloursTitle = rated.optString("coloursTitle"),
                coloursDetail = rated.optString("coloursDetail"),
                colours = rated.optJSONArray("colours").objects().mapNotNull {
                    val color = color(it.optString("color")) ?: return@mapNotNull null
                    ColourResults(color, it.optString("won"), it.optString("lost"), it.float("wonLength"), it.float("lostLength"))
                },
                endingsTitle = rated.optString("endingsTitle"),
                endings = rated.optJSONArray("endings").objects().map {
                    EndingResults(it.optString("label"), it.optString("count"), it.float("wonShare"), it.float("lostShare"))
                }
            )
        }
    )

    private fun opponentsCard(json: JSONObject): OpponentsCard {
        val you = json.optJSONObject("you")
        return OpponentsCard(
            title = json.optString("title"),
            detail = json.optString("detail"),
            buckets = json.optJSONArray("buckets").objects().map { RankBucket(it.optString("label"), it.float("height")) },
            youX = you?.float("x") ?: 0f,
            youLabel = you?.optString("label").orEmpty(),
            dots = json.optJSONArray("dots").objects().map { GameDot(it.float("x"), it.float("y"), it.optBoolean("won")) },
            weaker = json.optString("weaker"),
            stronger = json.optString("stronger"),
            legendWon = json.optString("legendWon"),
            legendLost = json.optString("legendLost"),
            legendBars = json.optString("legendBars")
        )
    }

    private fun JSONObject.float(key: String): Float = optDouble(key, 0.0).toFloat()

    private fun JSONArray?.ints(): List<Int> = if (this == null) emptyList() else (0 until length()).map { optInt(it) }
}
