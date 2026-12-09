package kimyou.games

import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

// The games list's measurements, shared by its rows and by the sum in [rowSizes], which must agree.

/** Row heights for each [RowSize]; [ListMeasures]' defaults are the same numbers. */
internal val COMPACT_ROW = 48.dp
internal val STANDARD_ROW = 72.dp
internal val ROOMY_ROW = 104.dp

/** A compact row's padding: the usual sides, and no more above and below than its height leaves. */
internal val COMPACT_PADDING = PaddingValues(horizontal = 16.dp)

/** Space above and below a group's heading. */
internal val HEADING_TOP = 20.dp
internal val HEADING_BOTTOM = 8.dp

/** The finished games' heading, which has See all beside it. */
internal val FINISHED_HEADING_TOP = 8.dp
internal val FINISHED_HEADING_ROW = 48.dp
internal val FINISHED_HEADING = FINISHED_HEADING_TOP + FINISHED_HEADING_ROW

/** How many a group holds, after its heading: "Your move 10". */
@Composable
internal fun GroupCount(count: Int) {
    Text(
        count.toString(),
        style = MaterialTheme.typography.titleSmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.padding(start = 6.dp)
    )
}
