package kimyou.games

import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenuPopup
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MediumFlexibleTopAppBar
import androidx.compose.material3.MenuDefaults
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
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kimyou.R
import kimyou.core.AccountLine
import kimyou.core.GameListEntry
import kimyou.core.GamesView
import kimyou.core.StoneColor
import kimyou.core.Turn
import kimyou.core.WaitingChallenge
import kimyou.design.AboutDialog
import kimyou.design.Avatar
import kimyou.design.ConfirmDialog
import kimyou.design.Skeleton
import kimyou.design.SkeletonFade
import kimyou.design.SkeletonRow
import kimyou.design.SkeletonTitle
import kimyou.design.Stone
import kimyou.design.itemMotion

/** What the games screen can ask for. */
interface GamesActions {
    fun refresh()

    fun openGame(gameId: Long)

    fun newGame()

    fun pastGames()

    fun withdrawChallenge(challengeId: Long)

    fun openSettings()

    fun signOut()

    fun allowNotifications()

    fun dismissNotificationsPrompt()
}

/**
 * My active games, in three groups: waiting on me, being scored, waiting on them; then my open
 * challenges, waiting for an opponent; then my last few finished games, with See all for the rest.
 * Pull down to check OGS again; New game finds or posts a challenge; your avatar opens a
 * menu with settings and signing out.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun GamesScreen(view: GamesView?, account: AccountLine?, version: String, askForNotifications: Boolean, actions: GamesActions) {
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    val list = rememberLazyListState()
    // The button says what it does until the list scrolls, then shrinks to its icon.
    val atTop by remember { derivedStateOf { list.firstVisibleItemIndex == 0 } }
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            MediumFlexibleTopAppBar(
                title = { Text(stringResource(R.string.games_title)) },
                actions = { AccountMenu(account, version, actions) },
                scrollBehavior = scroll
            )
        },
        floatingActionButton = {
            if (view != null) {
                ExtendedFloatingActionButton(
                    onClick = actions::newGame,
                    expanded = atTop,
                    icon = { Icon(painterResource(R.drawable.ic_add), contentDescription = null) },
                    text = { Text(stringResource(R.string.new_game)) }
                )
            }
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
            SkeletonFade(
                loading = view == null || (view.loading && view.games.isEmpty()),
                modifier = Modifier.fillMaxSize(),
                skeleton = { GamesSkeleton() }
            ) {
                if (view != null) GameList(view, askForNotifications, actions, list)
            }
        }
    }
}

/** The list's shape while it first loads: a group of games waiting on me, then the finished ones. */
@Composable
private fun GamesSkeleton() {
    Skeleton(stringResource(R.string.loading), Modifier.widthIn(max = 640.dp).fillMaxSize()) {
        Column(Modifier.padding(horizontal = 16.dp)) {
            listOf(2, 3).forEach { count ->
                SkeletonTitle(Modifier.padding(top = 20.dp, bottom = 8.dp))
                repeat(count) { SkeletonRow(it, count) }
            }
        }
    }
}

@Composable
private fun GameList(view: GamesView, askForNotifications: Boolean, actions: GamesActions, list: LazyListState) {
    var withdrawing by remember { mutableStateOf<WaitingChallenge?>(null) }
    val groups = listOf(
        R.string.turn_mine to view.games.filter { it.turn == Turn.MINE },
        R.string.turn_scoring to view.games.filter { it.turn == Turn.SCORING },
        R.string.turn_theirs to view.games.filter { it.turn == Turn.THEIRS }
    ).filter { (_, games) -> games.isNotEmpty() }

    Box(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
        LazyColumn(
            state = list,
            // Not stretched across a tablet: lists read best at about the width of a phone.
            modifier = Modifier
                .widthIn(max = 640.dp)
                .fillMaxSize(),
            // Room at the bottom for the New game button.
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, bottom = 96.dp)
        ) {
            if (askForNotifications) {
                item(key = "notifications") { Box(Modifier.itemMotion(this)) { NotificationsPrompt(actions) } }
            }
            if (view.message.isNotEmpty() || (groups.isEmpty() && view.waiting.isEmpty())) {
                item(key = "message") {
                    Text(
                        view.message.ifEmpty { stringResource(R.string.games_empty) },
                        style = MaterialTheme.typography.bodyLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.itemMotion(this).padding(vertical = 24.dp)
                    )
                }
            }
            groups.forEach { (title, games) -> group(title, games, actions) }
            if (view.waiting.isNotEmpty()) waiting(view.waiting) { withdrawing = it }
            if (view.finished.isNotEmpty()) {
                finishedTitle(onSeeAll = actions::pastGames)
                finishedGames(view.finished, onOpen = actions::openGame)
            }
        }
    }

    withdrawing?.let { challenge ->
        ConfirmDialog(
            title = challenge.withdraw.title,
            text = challenge.withdraw.text,
            confirmLabel = challenge.withdraw.confirmLabel,
            destructive = true,
            onConfirm = { actions.withdrawChallenge(challenge.challengeId) },
            onDismiss = { withdrawing = null }
        )
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private fun LazyListScope.group(title: Int, games: List<GameListEntry>, actions: GamesActions) {
    groupTitle(title)
    itemsIndexed(games, key = { _, game -> game.gameId }) { index, game ->
        SegmentedListItem(
            onClick = { actions.openGame(game.gameId) },
            shapes = ListItemDefaults.segmentedShapes(index = index, count = games.size),
            modifier = Modifier.itemMotion(this).padding(bottom = ListItemDefaults.SegmentedGap),
            leadingContent = { Stone(black = game.myColor == StoneColor.BLACK, size = 28.dp, grain = game.gameId) },
            supportingContent = { Text(details(game), maxLines = 1, overflow = TextOverflow.Ellipsis) }
        ) {
            Text(game.opponent, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
    }
}

private fun LazyListScope.groupTitle(title: Int) {
    item(key = "title-$title") {
        Text(
            stringResource(title),
            style = MaterialTheme.typography.titleSmall,
            color = MaterialTheme.colorScheme.primary,
            modifier = Modifier.itemMotion(this)
                .padding(top = 20.dp, bottom = 8.dp)
                .semantics { heading() }
        )
    }
}

/** My open challenges. Tapping one does nothing; its close button withdraws it, after asking. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private fun LazyListScope.waiting(challenges: List<WaitingChallenge>, withdraw: (WaitingChallenge) -> Unit) {
    groupTitle(R.string.turn_waiting)
    itemsIndexed(challenges, key = { _, challenge -> "challenge-${challenge.challengeId}" }) { index, challenge ->
        SegmentedListItem(
            onClick = { withdraw(challenge) },
            shapes = ListItemDefaults.segmentedShapes(index = index, count = challenges.size),
            modifier = Modifier.itemMotion(this).padding(bottom = ListItemDefaults.SegmentedGap),
            leadingContent = {
                Icon(painterResource(R.drawable.ic_hourglass), contentDescription = null, tint = MaterialTheme.colorScheme.tertiary)
            },
            trailingContent = {
                IconButton(onClick = { withdraw(challenge) }) {
                    Icon(painterResource(R.drawable.ic_close), contentDescription = stringResource(R.string.withdraw_challenge))
                }
            },
            supportingContent = { Text(challenge.details, maxLines = 1, overflow = TextOverflow.Ellipsis) }
        ) {
            Text(challenge.title, maxLines = 1, overflow = TextOverflow.Ellipsis)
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
private fun AccountMenu(account: AccountLine?, version: String, actions: GamesActions) {
    var open by remember { mutableStateOf(false) }
    var showingAbout by remember { mutableStateOf(false) }
    var confirmingSignOut by remember { mutableStateOf(false) }
    Box {
        val label = stringResource(R.string.account_menu)
        IconButton(onClick = { open = true }, modifier = Modifier.semantics { contentDescription = label }) {
            Avatar(account?.name, account?.avatar)
        }
        // Material's vertical menu: the app's own pages in one group, and signing out, which ends
        // the session, apart in another.
        val groups = listOf(
            listOf(
                MenuEntry(R.drawable.ic_settings, R.string.settings_title) { actions.openSettings() },
                MenuEntry(R.drawable.ic_info, R.string.about) { showingAbout = true }
            ),
            listOf(MenuEntry(R.drawable.ic_logout, R.string.sign_out) { confirmingSignOut = true })
        )
        DropdownMenuPopup(expanded = open, onDismissRequest = { open = false }) {
            groups.forEachIndexed { group, entries ->
                if (group > 0) Spacer(Modifier.height(MenuDefaults.GroupSpacing))
                Surface(
                    shape = MenuDefaults.groupShape(group, groups.size).shape,
                    color = MenuDefaults.groupStandardContainerColor,
                    tonalElevation = MenuDefaults.TonalElevation,
                    shadowElevation = MenuDefaults.ShadowElevation
                ) {
                    Column(Modifier.width(IntrinsicSize.Max)) {
                        entries.forEachIndexed { index, entry ->
                            DropdownMenuItem(
                                onClick = {
                                    open = false
                                    entry.onClick()
                                },
                                text = { Text(stringResource(entry.label)) },
                                shape = MenuDefaults.itemShape(index, entries.size).shape,
                                leadingIcon = { Icon(painterResource(entry.icon), contentDescription = null) }
                            )
                        }
                    }
                }
            }
        }
    }
    if (showingAbout) AboutDialog(version, onDismiss = { showingAbout = false })
    if (confirmingSignOut) {
        ConfirmDialog(
            title = stringResource(R.string.sign_out_title),
            text = stringResource(R.string.sign_out_text),
            confirmLabel = stringResource(R.string.sign_out),
            destructive = false,
            onConfirm = actions::signOut,
            onDismiss = { confirmingSignOut = false }
        )
    }
}

/** One item in the account menu. */
private class MenuEntry(@param:DrawableRes val icon: Int, @param:StringRes val label: Int, val onClick: () -> Unit)
