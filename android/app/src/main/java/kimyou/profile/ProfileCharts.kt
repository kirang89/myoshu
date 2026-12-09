package kimyou.profile

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.TextMeasurer
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.drawText
import androidx.compose.ui.text.rememberTextMeasurer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kimyou.core.CalendarCard
import kimyou.core.ChartPoint
import kimyou.core.ColourResults
import kimyou.core.EndingResults
import kimyou.core.OpponentsCard
import kimyou.core.StoneColor
import kimyou.design.drawStone
import kimyou.design.loss
import kimyou.design.win

// The profile's charts, drawn from positions the core has already worked out (0 to 1 across and
// up). They decide only how things look. Every number they show is in text too, in the cards or
// in their descriptions, so screen readers read the text.

/** How faint the deviation band is around the rating line. */
private const val BAND_ALPHA = 0.14f

/** Losses a touch fainter than wins, where both fill shapes side by side. */
private const val LOSS_ALPHA = 0.85f

/** The rating over a range: the line, a faint band of ± deviation, and a dot at now. */
@Composable
fun RatingChart(points: List<ChartPoint>, modifier: Modifier = Modifier) {
    val line = MaterialTheme.colorScheme.primary
    val grid = MaterialTheme.colorScheme.outlineVariant
    Canvas(modifier.clearAndSetSemantics {}) {
        val dash = PathEffect.dashPathEffect(floatArrayOf(2.dp.toPx(), 4.dp.toPx()))
        listOf(0.25f, 0.5f, 0.75f).forEach { f ->
            drawLine(grid, Offset(0f, size.height * f), Offset(size.width, size.height * f), 1.dp.toPx(), pathEffect = dash)
        }
        if (points.isEmpty()) return@Canvas

        fun at(x: Float, y: Float) = Offset(x * size.width, (1 - y) * size.height)
        val band = Path().apply {
            points.forEachIndexed { i, p -> at(p.x, p.high).let { if (i == 0) moveTo(it.x, it.y) else lineTo(it.x, it.y) } }
            points.asReversed().forEach { p -> at(p.x, p.low).let { lineTo(it.x, it.y) } }
            close()
        }
        drawPath(band, line.copy(alpha = BAND_ALPHA))
        val path = Path().apply {
            points.forEachIndexed { i, p -> at(p.x, p.y).let { if (i == 0) moveTo(it.x, it.y) else lineTo(it.x, it.y) } }
        }
        drawPath(path, line, style = Stroke(2.dp.toPx(), join = StrokeJoin.Round, cap = StrokeCap.Round))
        drawCircle(line, 4.dp.toPx(), at(points.last().x, points.last().y))
    }
}

/** A 10×10 grid, a square per percent of rated games: wins, then losses, then draws. */
@Composable
fun Waffle(won: Int, lost: Int, modifier: Modifier = Modifier) {
    val win = MaterialTheme.colorScheme.win
    val loss = MaterialTheme.colorScheme.loss
    val draw = MaterialTheme.colorScheme.outlineVariant
    Canvas(modifier.size(68.dp).clearAndSetSemantics {}) {
        val step = size.width / WAFFLE_SIDE
        val square = step * WAFFLE_FILL
        val corner = CornerRadius(1.2.dp.toPx())
        for (i in 0 until WAFFLE_SIDE * WAFFLE_SIDE) {
            val color = when {
                i < won -> win
                i < won + lost -> loss.copy(alpha = LOSS_ALPHA)
                else -> draw
            }
            drawRoundRect(color, Offset((i % WAFFLE_SIDE) * step, (i / WAFFLE_SIDE) * step), Size(square, square), corner)
        }
    }
}

private const val WAFFLE_SIDE = 10
private const val WAFFLE_FILL = 0.78f

/** A row per colour, a stone at the centre: losses as a bar to the left, wins to the right, the counts at the ends. */
@Composable
fun ColourButterfly(rows: List<ColourResults>, modifier: Modifier = Modifier) {
    val win = MaterialTheme.colorScheme.win
    val loss = MaterialTheme.colorScheme.loss
    val ink = MaterialTheme.colorScheme.onSurfaceVariant
    val text = rememberTextMeasurer()
    val style = TextStyle(color = ink, fontSize = 11.sp)
    val rowHeight = 20.dp
    val gap = 14.dp
    Canvas(
        modifier
            .height(rowHeight * rows.size + gap * (rows.size - 1).coerceAtLeast(0))
            .clearAndSetSemantics {}
    ) {
        val centre = size.width / 2
        // Room on each side for the longest bar and its count.
        val room = centre - LABEL_ROOM.dp.toPx()
        val corner = CornerRadius(4.dp.toPx())
        rows.forEachIndexed { i, row ->
            val top = i * (rowHeight + gap).toPx()
            val h = rowHeight.toPx()
            val lostWidth = row.lostLength * room
            val wonWidth = row.wonLength * room
            drawRoundRect(loss, Offset(centre - lostWidth, top), Size(lostWidth, h), corner)
            drawRoundRect(win, Offset(centre + 2.dp.toPx(), top), Size(wonWidth, h), corner)
            val stone = 8.dp.toPx()
            drawStone(row.color == StoneColor.BLACK, Offset(centre, top + h / 2), stone)
            // Counts beyond the bars' ends, or the stone's edge when a bar is short.
            val lostLabel = text.measure(row.lost, style)
            val lostEnd = centre - maxOf(lostWidth, stone) - 4.dp.toPx()
            drawText(lostLabel, topLeft = Offset(lostEnd - lostLabel.size.width, top + (h - lostLabel.size.height) / 2))
            val wonLabel = text.measure(row.won, style)
            val wonEnd = centre + maxOf(2.dp.toPx() + wonWidth, stone) + 4.dp.toPx()
            drawText(wonLabel, topLeft = Offset(wonEnd, top + (h - wonLabel.size.height) / 2))
        }
    }
}

/** Room, in dp, kept beside the bars for their counts. */
private const val LABEL_ROOM = 34

/** Resign, Pass, Time: a ring each, split into wins and losses, the count in the middle and the label under. */
@Composable
fun Endings(endings: List<EndingResults>, modifier: Modifier = Modifier) {
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
        endings.forEach { ending ->
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Box(Modifier.size(DONUT_SIZE), contentAlignment = Alignment.Center) {
                    Donut(ending, Modifier.size(DONUT_SIZE))
                    Text(ending.count, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                }
                Text(
                    ending.label,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 8.dp)
                )
            }
        }
    }
}

/** The prototype's rings: 30 dp across the middle of the stroke, 6 dp thick. */
internal val DONUT_SIZE = 66.dp

@Composable
private fun Donut(ending: EndingResults, modifier: Modifier) {
    val win = MaterialTheme.colorScheme.win
    val loss = MaterialTheme.colorScheme.loss
    val empty = MaterialTheme.colorScheme.outlineVariant
    Canvas(modifier.clearAndSetSemantics {}) {
        val stroke = 6.dp.toPx()
        val radius = 30.dp.toPx()
        val topLeft = Offset(center.x - radius, center.y - radius)
        val box = Size(radius * 2, radius * 2)
        val both = ending.wonShare > 0f && ending.lostShare > 0f
        // A small gap between the two, as round caps would otherwise meet.
        val gap = if (both) DONUT_GAP else 0f
        if (ending.wonShare + ending.lostShare == 0f) {
            drawArc(empty, 0f, FULL_TURN, false, topLeft, box, style = Stroke(stroke))
            return@Canvas
        }
        val start = -QUARTER_TURN
        if (ending.wonShare > 0f) {
            drawArc(win, start, ending.wonShare * FULL_TURN - gap, false, topLeft, box, style = Stroke(stroke, cap = StrokeCap.Round))
        }
        if (ending.lostShare > 0f) {
            val lostStart = start + ending.wonShare * FULL_TURN + gap
            drawArc(
                loss,
                lostStart,
                ending.lostShare * FULL_TURN - 2 * gap,
                false,
                topLeft,
                box,
                style = Stroke(stroke, cap = StrokeCap.Round)
            )
        }
    }
}

private const val FULL_TURN = 360f
private const val QUARTER_TURN = 90f
private const val DONUT_GAP = 11f

/**
 * Opponents by rank on one axis: bars of how many games at each rank on top; below, each game a
 * dot, wins above the line and losses below; a dashed line through both at my own rank.
 */
@Composable
fun OpponentsChart(card: OpponentsCard, modifier: Modifier = Modifier) {
    val win = MaterialTheme.colorScheme.win
    val loss = MaterialTheme.colorScheme.loss
    val bars = MaterialTheme.colorScheme.onSurfaceVariant
    val axis = MaterialTheme.colorScheme.outlineVariant
    val you = MaterialTheme.colorScheme.primary
    val text = rememberTextMeasurer()
    val small = TextStyle(color = bars, fontSize = 11.sp)
    val smaller = TextStyle(color = bars, fontSize = 10.sp)
    Canvas(modifier.height(OPPONENTS_HEIGHT).semantics { contentDescription = "${card.title}, ${card.detail}" }) {
        val n = card.buckets.size.coerceAtLeast(1)
        val bucket = size.width / n
        val dp = 1.dp.toPx()
        val barsBottom = 60 * dp
        val barsRoom = 42 * dp
        val line = 112 * dp
        val dotRoom = 36 * dp
        card.buckets.forEachIndexed { i, b ->
            val h = b.height * barsRoom
            val w = bucket * BAR_FILL
            drawRoundRect(
                bars.copy(alpha = BAR_ALPHA),
                Offset(i * bucket + (bucket - w) / 2, barsBottom - h),
                Size(w, h),
                CornerRadius(4 * dp)
            )
            centredText(text, b.label, small, Offset((i + 0.5f) * bucket, 168 * dp))
        }
        drawLine(axis, Offset(0f, line), Offset(size.width, line), dp)
        card.dots.forEach { dot ->
            val y = if (dot.won) line - 6 * dp - dot.y * dotRoom else line + 6 * dp + dot.y * dotRoom
            drawCircle((if (dot.won) win else loss).copy(alpha = LOSS_ALPHA), 2.1f * dp, Offset(dot.x * size.width, y))
        }
        val youX = card.youX * size.width
        drawLine(
            you,
            Offset(youX, 16 * dp),
            Offset(youX, 160 * dp),
            1.5f * dp,
            pathEffect = PathEffect.dashPathEffect(
                floatArrayOf(
                    3 * dp,
                    3 * dp
                )
            )
        )
        val label = text.measure(card.youLabel, small.copy(color = you))
        // Beside the line, kept inside the chart.
        val labelX = (youX + 6 * dp).coerceAtMost(size.width - label.size.width)
        drawText(label, topLeft = Offset(if (labelX < youX) youX - 6 * dp - label.size.width else labelX, 0f))
        val weaker = text.measure(card.weaker, smaller)
        drawText(weaker, topLeft = Offset(0f, 182 * dp))
        val stronger = text.measure(card.stronger, smaller)
        drawText(stronger, topLeft = Offset(size.width - stronger.size.width, 182 * dp))
    }
}

/** The opponents chart's height, which its skeleton shares. */
internal val OPPONENTS_HEIGHT = 198.dp
private const val BAR_FILL = 0.8f
private const val BAR_ALPHA = 0.45f

private fun DrawScope.centredText(measurer: TextMeasurer, text: String, style: TextStyle, centre: Offset) {
    val laid = measurer.measure(text, style)
    drawText(laid, topLeft = Offset(centre.x - laid.size.width / 2, centre.y - laid.size.height / 2))
}

/** A year of days, a column per week: empty days in the container's shade, days with games in the primary colour, darker for more. */
@Composable
fun YearCalendar(card: CalendarCard, modifier: Modifier = Modifier) {
    val played = MaterialTheme.colorScheme.primary
    val none = MaterialTheme.colorScheme.surfaceContainerHighest
    Column(modifier) {
        val weeks = (card.days.size + DAYS - 1) / DAYS
        Canvas(
            Modifier
                .fillMaxWidth()
                .height(CALENDAR_HEIGHT)
                .clearAndSetSemantics {}
        ) {
            val step = minOf(size.width / weeks.coerceAtLeast(1), size.height / DAYS)
            val square = step * CELL_FILL
            val corner = CornerRadius(1.2.dp.toPx())
            card.days.forEachIndexed { i, level ->
                if (level < 0) return@forEachIndexed
                val color = if (level == 0) none else played.copy(alpha = LEVEL_ALPHA.getOrElse(level) { 1f })
                drawRoundRect(color, Offset((i / DAYS) * step, (i % DAYS) * step), Size(square, square), corner)
            }
        }
        Row(Modifier.fillMaxWidth().padding(top = 4.dp)) {
            Text(card.start, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Box(Modifier.weight(1f))
            Text(card.end, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

private const val DAYS = 7
private const val CELL_FILL = 0.8f

/** The calendar's height, which its skeleton shares. */
internal val CALENDAR_HEIGHT = 46.dp

/** How strong a day's square is, by the core's level (1 to CalendarCard.MOST). */
private val LEVEL_ALPHA = listOf(0f, 0.5f, 0.78f, 1f)
