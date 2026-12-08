package kimyou.games

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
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
import kimyou.R
import kimyou.core.FinishedGameEntry
import kimyou.core.Outcome
import kimyou.core.StoneColor
import kimyou.design.Stone
import kimyou.design.itemMotion
import kimyou.design.loss
import kimyou.design.win

/** Finished games as a group of rows: my colour, the opponent, size and date, and the result. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
internal fun LazyListScope.finishedGames(games: List<FinishedGameEntry>, onOpen: (Long) -> Unit, modifier: Modifier = Modifier) {
    itemsIndexed(games, key = { _, game -> "finished-${game.gameId}" }) { index, game ->
        SegmentedListItem(
            onClick = { onOpen(game.gameId) },
            shapes = ListItemDefaults.segmentedShapes(index = index, count = games.size),
            modifier = Modifier.itemMotion(this).then(modifier).padding(bottom = ListItemDefaults.SegmentedGap),
            leadingContent = { Stone(black = game.myColor == StoneColor.BLACK, size = 28.dp, grain = game.gameId) },
            trailingContent = { ResultText(game) },
            supportingContent = { Text(game.details, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        ) {
            Text(game.opponent, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

/** "Won by 6.5" in green, "Lost by resignation" in red, right-aligned in a column of its own. */
@Composable
private fun ResultText(game: FinishedGameEntry) {
    Text(
        game.result,
        style = MaterialTheme.typography.labelMedium,
        color = outcomeColor(game.outcome),
        textAlign = TextAlign.End,
        maxLines = 2,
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

/** A group's heading, as the other groups have, with See all at its end. */
internal fun LazyListScope.finishedTitle(onSeeAll: () -> Unit) {
    item(key = "title-finished") {
        Row(
            Modifier.itemMotion(this)
                .fillMaxWidth()
                .padding(top = 8.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                stringResource(R.string.finished_title),
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.primary,
                modifier = Modifier
                    .padding(start = 4.dp)
                    .semantics { heading() }
            )
            TextButton(onClick = onSeeAll) { Text(stringResource(R.string.see_all)) }
        }
    }
}
