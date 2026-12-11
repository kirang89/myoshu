package myoshu.games

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import myoshu.R
import myoshu.core.FinishedGameEntry
import myoshu.core.Outcome
import myoshu.core.StoneColor
import myoshu.design.BoardThumbnail
import myoshu.design.Stone
import myoshu.design.itemMotion
import myoshu.design.loss
import myoshu.design.win

/**
 * Finished games as a group of rows: my colour, the opponent, size and date, and the result.
 * Compact rows leave out the size and date; roomy ones picture the board.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
internal fun LazyListScope.finishedGames(
    games: List<FinishedGameEntry>,
    onOpen: (Long) -> Unit,
    modifier: Modifier = Modifier,
    size: RowSize = RowSize.STANDARD
) {
    itemsIndexed(games, key = { _, game -> "finished-${game.gameId}" }) { index, game ->
        val compact = size == RowSize.COMPACT
        SegmentedListItem(
            onClick = { onOpen(game.gameId) },
            shapes = ListItemDefaults.segmentedShapes(index = index, count = games.size),
            modifier = Modifier.itemMotion(this).then(modifier)
                .padding(bottom = ListItemDefaults.SegmentedGap)
                .height(
                    when (size) {
                        RowSize.COMPACT -> COMPACT_ROW
                        RowSize.STANDARD -> STANDARD_ROW
                        RowSize.ROOMY -> ROOMY_ROW
                    }
                ),
            contentPadding = if (compact) COMPACT_PADDING else ListItemDefaults.ContentPadding,
            verticalAlignment = Alignment.CenterVertically,
            leadingContent = {
                if (size == RowSize.ROOMY) {
                    BoardThumbnail(game.width, game.height)
                } else {
                    Stone(black = game.myColor == StoneColor.BLACK, size = if (compact) 20.dp else 28.dp, grain = game.gameId)
                }
            },
            trailingContent = { ResultText(game, maxLines = if (compact) 1 else 2) },
            supportingContent = if (compact) null else ({ Text(game.details, maxLines = 1, overflow = TextOverflow.Ellipsis) })
        ) {
            Text(game.opponent, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** "Won by 6.5" in green, "Lost by resignation" in red, right-aligned in a column of its own. */
@Composable
private fun ResultText(game: FinishedGameEntry, maxLines: Int) {
    Text(
        game.result,
        style = MaterialTheme.typography.labelMedium,
        color = outcomeColor(game.outcome),
        textAlign = TextAlign.End,
        maxLines = maxLines,
        overflow = TextOverflow.Ellipsis,
        modifier = Modifier.widthIn(max = RESULT_WIDTH)
    )
}

/** Wide enough for "Lost by resignation" on one line. */
private val RESULT_WIDTH = 132.dp

@Composable
internal fun outcomeColor(outcome: Outcome): Color = when (outcome) {
    Outcome.WON -> MaterialTheme.colorScheme.win
    Outcome.LOST -> MaterialTheme.colorScheme.loss
    Outcome.NONE -> MaterialTheme.colorScheme.onSurfaceVariant
}

/**
 * A group's heading, as the other groups have, with See all at its end, and how many finished
 * games there are when that's more than the list shows.
 */
internal fun LazyListScope.finishedTitle(count: Int?, onSeeAll: () -> Unit) {
    item(key = "title-finished") {
        Row(
            Modifier.itemMotion(this)
                .fillMaxWidth()
                .padding(top = FINISHED_HEADING_TOP)
                .height(FINISHED_HEADING_ROW),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(Modifier.semantics(mergeDescendants = true) { heading() }, verticalAlignment = Alignment.CenterVertically) {
                Text(
                    stringResource(R.string.finished_title),
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.primary
                )
                if (count != null) GroupCount(count)
            }
            TextButton(onClick = onSeeAll) { Text(stringResource(R.string.see_all)) }
        }
    }
}
