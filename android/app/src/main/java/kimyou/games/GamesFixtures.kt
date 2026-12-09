package kimyou.games

import kimyou.core.FinishedGameEntry
import kimyou.core.GameListEntry
import kimyou.core.GamesView
import kimyou.core.Outcome
import kimyou.core.StoneColor
import kimyou.core.Turn

/**
 * Debug builds only: made-up games lists, for checking how the list sizes its rows without an
 * account that has that many games (`just device games busy|mid|quiet`). Null for any other name,
 * which goes back to the real list.
 */
// Made-up games: the numbers are the data.
@Suppress("MagicNumber")
object GamesFixtures {
    fun named(name: String): GamesView? = when (name) {
        "busy" -> busy()
        "mid" -> mid()
        "quiet" -> quiet()
        else -> null
    }

    /** Ten games on my move, five on theirs, twenty finished. */
    private fun busy(): GamesView {
        val clocks = listOf(
            "3 h left", "9 h left", "14 h left", "1 day left", "1 day left",
            "2 days left", "2 days left", "3 days left", "4 days left", "6 days left"
        )
        val sizes = listOf(19, 19, 13, 9, 19, 13, 19, 9, 19, 13, 19, 19, 9, 13, 19)
        val mine = clocks.mapIndexed { i, clock ->
            game(i, sizes[i], Turn.MINE, black = i % 3 != 1, clock = clock, urgent = i < 3)
        }
        val theirs = (10 until 15).map { game(it, sizes[it], Turn.THEIRS, black = it % 2 == 0) }
        return view(mine + theirs, finished = FINISHED, total = 20)
    }

    /** Four on my move, four on theirs, two finished. */
    private fun mid(): GamesView {
        val mine = listOf(
            game(0, 19, Turn.MINE, black = true, clock = "5 h left", urgent = true, name = "Friendly Match"),
            game(3, 9, Turn.MINE, black = false, clock = "1 day left"),
            game(4, 19, Turn.MINE, black = true, clock = "2 days left", name = "Ladder"),
            game(7, 13, Turn.MINE, black = false, clock = "4 days left")
        )
        val theirs =
            listOf(
                game(10, 19, Turn.THEIRS, true),
                game(11, 13, Turn.THEIRS, false),
                game(12, 9, Turn.THEIRS, true),
                game(13, 19, Turn.THEIRS, false)
            )
        return view(mine + theirs, finished = FINISHED.take(2), total = 2)
    }

    /** One of each. */
    private fun quiet(): GamesView = view(
        listOf(
            game(0, 19, Turn.MINE, black = true, clock = "2 days left", name = "Friendly Match", moveNumber = 87),
            game(1, 13, Turn.THEIRS, black = false, moveNumber = 42)
        ),
        finished = listOf(FINISHED.first().copy(details = "9×9 · 3 Dec", width = 9, height = 9)),
        total = 20
    )

    private val OPPONENTS = listOf(
        "Takemiya", "lina_g", "Hoshino", "mkeller", "Ana Ruiz", "tsumego_fan", "Ishida 2d", "Rohan K",
        "quietpond", "Sabaki", "Yuna", "Corvid", "p.okafor", "Tenuki", "Mira"
    )

    private val FINISHED = listOf(
        FinishedGameEntry(901, "Hoshino", StoneColor.BLACK, "19×19 · 3 Dec", "Won by 6.5", Outcome.WON),
        FinishedGameEntry(902, "lina_g", StoneColor.WHITE, "13×13 · 28 Nov", "Lost by resignation", Outcome.LOST, 13, 13),
        FinishedGameEntry(903, "Yuna", StoneColor.BLACK, "9×9 · 21 Nov", "Won on time", Outcome.WON, 9, 9)
    )

    private fun game(
        index: Int,
        size: Int,
        turn: Turn,
        black: Boolean,
        clock: String = "",
        urgent: Boolean = false,
        name: String = "",
        moveNumber: Int = 40 + index * 7
    ) = GameListEntry(
        gameId = 800L + index,
        name = name,
        opponent = OPPONENTS[index],
        myColor = if (black) StoneColor.BLACK else StoneColor.WHITE,
        size = size,
        turn = turn,
        moveNumber = moveNumber,
        clock = clock,
        urgent = urgent
    )

    private fun view(games: List<GameListEntry>, finished: List<FinishedGameEntry>, total: Int) =
        GamesView(loading = false, message = "", games = games, finished = finished, finishedTotal = total)
}
