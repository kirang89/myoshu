package kimyou.core

import org.json.JSONObject

/**
 * A finished game, opened for review (core/src/screens/views.ts, ReviewView): a move tree with the
 * game as its trunk, moves tried as variations, and notes, ratings and marks on any move.
 */
data class ReviewView(
    /** The toolbar's label: "Move 40", or "40 + 2" in a variation. */
    val label: String,
    /** "of 98", or "variation". */
    val sublabel: String,
    /** "Move 40 of 98", "Variation from move 40, move 2". */
    val spoken: String,
    val canGoBack: Boolean,
    val canGoForward: Boolean,
    /** At a branch, or in a variation: the lines to switch between. */
    val lines: LineSwitcher?,
    /** In a variation with no switcher: where it left the game, and a way back. */
    val variation: VariationChip?,
    /** What tapping and holding do, while the review is empty; else "". */
    val hint: String,
    val canUndo: Boolean,
    /** Offer the tree: the review has a variation. */
    val hasTree: Boolean,
    val note: NoteView,
    val ratings: List<RatingChoice>,
    val markers: List<SliderMarker>,
    /** The game's moves with chat at them, for dots on the slider's track. */
    val chatMoves: List<Int>,
    /** A held point's marks popup; null when it's closed. */
    val marking: MarkingView?,
    /** The tree, while its sheet is open. */
    val tree: TreeView?,
    /** Something to say briefly; a new [noticeId] means a new notice. */
    val notice: String,
    val noticeId: Int,
    val download: ReviewDownload
)

data class LineSwitcher(val from: String, val lines: List<LineChoice>)

data class LineChoice(val letter: String, val label: String, val color: StoneColor, val selected: Boolean)

data class VariationChip(val text: String, val spoken: String)

data class NoteView(val text: String, val rating: RatingChoice?, val title: String, val add: String, val placeholder: String)

data class RatingChoice(val rating: String, val glyph: String, val label: String)

data class SliderMarker(val move: Int, val summary: String, val tooltip: String, val shown: Boolean)

/** An intersection, counted from the top left, from 0. */
data class BoardPoint(val x: Int, val y: Int)

enum class MarkKind(val wire: String) {
    TRIANGLE("triangle"),
    SQUARE("square"),
    CIRCLE("circle"),
    CROSS("cross"),
    LETTER("letter"),
    NUMBER("number");

    internal companion object {
        fun of(wire: String): MarkKind? = entries.firstOrNull { it.wire == wire }
    }
}

data class MarkingView(val point: BoardPoint, val options: List<MarkOption>, val canRemove: Boolean)

data class MarkOption(val kind: MarkKind, val label: String, val on: Boolean)

/** The review as a vertical tree: a row per move from the start down, the game in column 0. */
data class TreeView(val title: String, val subtitle: String, val rows: Int, val columns: Int, val nodes: List<TreeNode>)

data class TreeNode(
    val id: Int,
    val row: Int,
    val column: Int,
    val parent: Int?,
    /** Null for the start. */
    val color: StoneColor?,
    /** A tried move's number, as on the board; "" for the game's own moves. */
    val number: String,
    /** "Start", "Move 40", "40 + 2" */
    val label: String,
    val trunk: Boolean,
    val hasNote: Boolean,
    /** "!?" and so on, or "". */
    val rating: String,
    val hasMarks: Boolean,
    val current: Boolean,
    val onPath: Boolean
)

data class ReviewDownload(val enabled: Boolean, val summary: String, val fileName: String)

/** What can be asked of a finished game's review, as well as the game's own intents. */
sealed interface ReviewIntent : GameIntent {
    /** Puts a mark on a point of the shown move, or takes it off (null). */
    data class Mark(val point: BoardPoint, val kind: MarkKind?) : ReviewIntent

    data object CloseMarks : ReviewIntent

    /** Along the shown line: ±1, ±10. */
    data class Step(val by: Int) : ReviewIntent

    /** Shows a move of the review, by its tree id. */
    data class ShowNode(val node: Int) : ReviewIntent

    data class SwitchLine(val line: Int) : ReviewIntent

    data object LeaveVariation : ReviewIntent

    /** The shown move's note and rating ("good", "bad", "interesting", "doubtful"); "" and null take them off. */
    data class SaveNote(val text: String, val rating: String?) : ReviewIntent

    /** Deletes a tried move and every move after it. */
    data class DeleteNode(val node: Int) : ReviewIntent

    data object Undo : ReviewIntent

    data object OpenTree : ReviewIntent

    data object CloseTree : ReviewIntent
}

/** Where a held point is in the board's WebView, as fractions of its width and height. */
data class BoardPlace(val x: Float, val y: Float)

internal object ReviewJson {
    fun reviewView(json: JSONObject) = ReviewView(
        label = json.optString("label"),
        sublabel = json.optString("sublabel"),
        spoken = json.optString("spoken"),
        canGoBack = json.optBoolean("canGoBack"),
        canGoForward = json.optBoolean("canGoForward"),
        lines = json.optJSONObject("lines")?.let { lines ->
            LineSwitcher(
                from = lines.optString("from"),
                lines = lines.optJSONArray("lines").objects().map {
                    LineChoice(
                        letter = it.optString("letter"),
                        label = it.optString("label"),
                        color = if (it.optString("color") == "white") StoneColor.WHITE else StoneColor.BLACK,
                        selected = it.optBoolean("selected")
                    )
                }
            )
        },
        variation = json.optJSONObject("variation")?.let { VariationChip(it.optString("text"), it.optString("spoken")) },
        hint = json.optString("hint"),
        canUndo = json.optBoolean("canUndo"),
        hasTree = json.optBoolean("hasTree"),
        note = json.optJSONObject("note").let { note ->
            NoteView(
                text = note?.optString("text").orEmpty(),
                rating = note?.optJSONObject("rating")?.let(::ratingChoice),
                title = note?.optString("title").orEmpty(),
                add = note?.optString("add").orEmpty(),
                placeholder = note?.optString("placeholder").orEmpty()
            )
        },
        ratings = json.optJSONArray("ratings").objects().map(::ratingChoice),
        markers = json.optJSONArray("markers").objects().map {
            SliderMarker(it.optInt("move"), it.optString("summary"), it.optString("tooltip"), it.optBoolean("shown"))
        },
        chatMoves = json.optJSONArray("chatMoves")?.let { moves -> (0 until moves.length()).map(moves::optInt) }.orEmpty(),
        marking = json.optJSONObject("marking")?.let { marking ->
            MarkingView(
                point = point(marking.optJSONObject("point")),
                options = marking.optJSONArray("options").objects().mapNotNull { option ->
                    MarkKind.of(option.optString("kind"))?.let { MarkOption(it, option.optString("label"), option.optBoolean("on")) }
                },
                canRemove = marking.optBoolean("canRemove")
            )
        },
        tree = json.optJSONObject("tree")?.let(::treeView),
        notice = json.optString("notice"),
        noticeId = json.optInt("noticeId"),
        download = json.optJSONObject("download").let {
            ReviewDownload(it?.optBoolean("enabled") ?: false, it?.optString("summary").orEmpty(), it?.optString("fileName").orEmpty())
        }
    )

    fun place(json: JSONObject?): BoardPlace? = json?.let { BoardPlace(it.optDouble("x").toFloat(), it.optDouble("y").toFloat()) }

    private fun ratingChoice(json: JSONObject) = RatingChoice(json.optString("rating"), json.optString("glyph"), json.optString("label"))

    private fun point(json: JSONObject?) = BoardPoint(json?.optInt("x") ?: 0, json?.optInt("y") ?: 0)

    private fun treeView(json: JSONObject) = TreeView(
        title = json.optString("title"),
        subtitle = json.optString("subtitle"),
        rows = json.optInt("rows"),
        columns = json.optInt("columns"),
        nodes = json.optJSONArray("nodes").objects().map {
            TreeNode(
                id = it.optInt("id"),
                row = it.optInt("row"),
                column = it.optInt("column"),
                parent = if (it.isNull("parent")) null else it.optInt("parent"),
                color = color(it.optString("color")),
                number = it.optString("number"),
                label = it.optString("label"),
                trunk = it.optBoolean("trunk"),
                hasNote = it.optBoolean("hasNote"),
                rating = it.optString("rating"),
                hasMarks = it.optBoolean("hasMarks"),
                current = it.optBoolean("current"),
                onPath = it.optBoolean("onPath")
            )
        }
    )

    fun intent(intent: ReviewIntent): JSONObject = when (intent) {
        is ReviewIntent.Mark -> JSONObject().put("type", "mark").put(
            "point",
            JSONObject().put("x", intent.point.x).put("y", intent.point.y)
        )
            .put("kind", intent.kind?.wire ?: JSONObject.NULL)

        ReviewIntent.CloseMarks -> JSONObject().put("type", "close-marks")

        is ReviewIntent.Step -> JSONObject().put("type", "step").put("by", intent.by)

        is ReviewIntent.ShowNode -> JSONObject().put("type", "show-node").put("node", intent.node)

        is ReviewIntent.SwitchLine -> JSONObject().put("type", "switch-line").put("line", intent.line)

        ReviewIntent.LeaveVariation -> JSONObject().put("type", "leave-variation")

        is ReviewIntent.SaveNote -> JSONObject().put("type", "save-note").put("text", intent.text).put(
            "rating",
            intent.rating ?: JSONObject.NULL
        )

        is ReviewIntent.DeleteNode -> JSONObject().put("type", "delete-node").put("node", intent.node)

        ReviewIntent.Undo -> JSONObject().put("type", "undo")

        ReviewIntent.OpenTree -> JSONObject().put("type", "open-tree")

        ReviewIntent.CloseTree -> JSONObject().put("type", "close-tree")
    }
}
