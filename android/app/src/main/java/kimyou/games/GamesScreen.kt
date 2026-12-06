package kimyou.games

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MediumFlexibleTopAppBar
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kimyou.R
import kimyou.core.GameListEntry
import kimyou.core.GamesView
import kimyou.core.StoneColor
import kimyou.core.Turn
import kimyou.design.Stone

/** What the games screen can ask for. */
interface GamesActions {
    fun refresh()

    fun openGame(gameId: Long)

    fun openSettings()

    fun signOut()

    fun allowNotifications()

    fun dismissNotificationsPrompt()
}

/**
 * My active games, in three groups: waiting on me, being scored, waiting on them. Pull down to
 * check OGS again; the overflow menu has settings and signing out.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun GamesScreen(view: GamesView?, askForNotifications: Boolean, actions: GamesActions) {
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            MediumFlexibleTopAppBar(
                title = { Text(stringResource(R.string.games_title)) },
                actions = { OverflowMenu(actions) },
                scrollBehavior = scroll
            )
        }
    ) { padding ->
        val pull = rememberPullToRefreshState()
        val refreshing = view?.loading == true && view.games.isNotEmpty()
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = actions::refresh,
            state = pull,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            indicator = {
                PullToRefreshDefaults.LoadingIndicator(
                    state = pull,
                    isRefreshing = refreshing,
                    modifier = Modifier.align(Alignment.TopCenter)
                )
            }
        ) {
            if (view == null || (view.loading && view.games.isEmpty())) {
                LoadingIndicator(
                    Modifier
                        .align(Alignment.Center)
                        .size(64.dp)
                )
            } else {
                GameList(view, askForNotifications, actions)
            }
        }
    }
}

@Composable
private fun GameList(view: GamesView, askForNotifications: Boolean, actions: GamesActions) {
    val groups = listOf(
        R.string.turn_mine to view.games.filter { it.turn == Turn.MINE },
        R.string.turn_scoring to view.games.filter { it.turn == Turn.SCORING },
        R.string.turn_theirs to view.games.filter { it.turn == Turn.THEIRS }
    ).filter { (_, games) -> games.isNotEmpty() }

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        LazyColumn(
            // Not stretched across a tablet: lists read best at about the width of a phone.
            modifier = Modifier
                .widthIn(max = 640.dp)
                .fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 24.dp)
        ) {
            if (askForNotifications) {
                item(key = "notifications") { NotificationsPrompt(actions) }
            }
            if (view.message.isNotEmpty() || groups.isEmpty()) {
                item(key = "message") {
                    Text(
                        view.message.ifEmpty { stringResource(R.string.games_empty) },
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(vertical = 24.dp)
                    )
                }
            }
            groups.forEach { (title, games) -> group(title, games, actions) }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private fun LazyListScope.group(title: Int, games: List<GameListEntry>, actions: GamesActions) {
    item(key = "title-$title") {
        Text(
            stringResource(title),
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier
                .padding(top = 20.dp, bottom = 8.dp, start = 4.dp)
                .semantics { heading() }
        )
    }
    itemsIndexed(games, key = { _, game -> game.gameId }) { index, game ->
        SegmentedListItem(
            onClick = { actions.openGame(game.gameId) },
            shapes = ListItemDefaults.segmentedShapes(index = index, count = games.size),
            modifier = Modifier.padding(bottom = ListItemDefaults.SegmentedGap),
            leadingContent = { Stone(black = game.myColor == StoneColor.BLACK, size = 28.dp) },
            supportingContent = { Text(details(game), maxLines = 1, overflow = TextOverflow.Ellipsis) },
            trailingContent = { if (game.turn == Turn.MINE) YourMoveBadge() }
        ) {
            Text(game.opponent, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

@Composable
private fun details(game: GameListEntry): String {
    val size = if (game.name.isEmpty()) {
        stringResource(R.string.game_details_no_name, game.size)
    } else {
        stringResource(R.string.game_details, game.size, game.name)
    }
    val color = stringResource(if (game.myColor == StoneColor.BLACK) R.string.playing_black else R.string.playing_white)
    return "$size · $color"
}

@Composable
private fun YourMoveBadge() {
    Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primary) {
        Text(
            stringResource(R.string.turn_mine),
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onPrimary,
            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp)
        )
    }
}

/** Asks for the notification permission in context, saying what it's for, as Android's guidelines ask. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun NotificationsPrompt(actions: GamesActions) {
    Card(
        colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer),
        shape = MaterialTheme.shapes.extraLarge,
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 8.dp)
    ) {
        Column(Modifier.padding(20.dp)) {
            Text(stringResource(R.string.notifications_card_title), style = MaterialTheme.typography.titleMedium)
            Spacer(Modifier.height(4.dp))
            Text(stringResource(R.string.notifications_card_text), style = MaterialTheme.typography.bodyMedium)
            Spacer(Modifier.height(16.dp))
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.End)) {
                TextButton(onClick = actions::dismissNotificationsPrompt, shapes = ButtonDefaults.shapes()) {
                    Text(stringResource(R.string.notifications_card_dismiss))
                }
                Button(onClick = actions::allowNotifications, shapes = ButtonDefaults.shapes()) {
                    Text(stringResource(R.string.notifications_card_allow))
                }
            }
        }
    }
}

@Composable
private fun OverflowMenu(actions: GamesActions) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(painterResource(R.drawable.ic_more_vert), contentDescription = stringResource(R.string.more_options))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(text = { Text(stringResource(R.string.settings_title)) }, onClick = {
                open = false
                actions.openSettings()
            })
            DropdownMenuItem(text = { Text(stringResource(R.string.sign_out)) }, onClick = {
                open = false
                actions.signOut()
            })
        }
    }
}
