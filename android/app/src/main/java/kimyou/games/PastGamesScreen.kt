package kimyou.games

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MediumFlexibleTopAppBar
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kimyou.R
import kimyou.core.PastGamesIntent
import kimyou.core.PastGamesView
import kimyou.design.OfflineLine
import kimyou.design.Skeleton
import kimyou.design.SkeletonChips
import kimyou.design.SkeletonFade
import kimyou.design.SkeletonRow
import kimyou.design.SkeletonTitle
import kimyou.design.itemMotion

/** What the Past games screen can ask for. */
interface PastGamesActions {
    fun send(intent: PastGamesIntent)

    fun openGame(gameId: Long)

    fun back()
}

/**
 * Every finished game of mine, newest first, grouped by month, narrowed by the All, Won and Lost
 * chips. Older games load as the list nears its end; tapping one opens it for review.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun PastGamesScreen(view: PastGamesView?, actions: PastGamesActions) {
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    val list = rememberLazyListState()
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            Column {
                MediumFlexibleTopAppBar(
                    title = { Text(stringResource(R.string.past_games_title)) },
                    navigationIcon = {
                        IconButton(onClick = actions::back) {
                            Icon(painterResource(R.drawable.ic_arrow_back), contentDescription = stringResource(R.string.back))
                        }
                    },
                    scrollBehavior = scroll
                )
                OfflineLine(view?.offline.orEmpty())
            }
        }
    ) { padding ->
        val pull = rememberPullToRefreshState()
        val refreshing = view?.loading == true && view.months.isNotEmpty()
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = { actions.send(PastGamesIntent.Refresh) },
            state = pull,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            contentAlignment = Alignment.TopCenter,
            indicator = {
                PullToRefreshDefaults.LoadingIndicator(
                    state = pull,
                    isRefreshing = refreshing,
                    modifier = Modifier.align(Alignment.TopCenter)
                )
            }
        ) {
            SkeletonFade(
                loading = view == null || (view.loading && view.months.isEmpty()),
                modifier = Modifier.fillMaxSize(),
                skeleton = { PastGamesSkeleton() }
            ) {
                if (view != null) PastGamesList(view, actions, list)
            }
        }
    }
}

/** The list's shape while it first loads: the filter chips, then a couple of months of games. */
@Composable
private fun PastGamesSkeleton() {
    Skeleton(stringResource(R.string.loading), Modifier.widthIn(max = 640.dp).fillMaxSize()) {
        Column {
            SkeletonChips(listOf(56.dp, 64.dp, 64.dp), Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp))
            listOf(4, 3).forEach { count ->
                SkeletonTitle(Modifier.padding(top = 20.dp, bottom = 8.dp, start = 16.dp))
                repeat(count) { SkeletonRow(it, count, Modifier.padding(horizontal = 16.dp), trailing = true) }
            }
        }
    }
}

/** How close to the end of the list, in rows, the next page is asked for. */
private const val LOAD_AHEAD = 5

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun PastGamesList(view: PastGamesView, actions: PastGamesActions, list: LazyListState) {
    // Ask for older games as the end comes into view. A filter that hides most games leaves the
    // end in view, so this asks again after each page until the list fills or runs out.
    val nearEnd by remember {
        derivedStateOf {
            val last = list.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0
            last >= list.layoutInfo.totalItemsCount - LOAD_AHEAD
        }
    }
    LaunchedEffect(nearEnd, view.more, view.loadingMore) {
        if (nearEnd && view.more && !view.loadingMore) actions.send(PastGamesIntent.LoadMore)
    }

    LazyColumn(
        state = list,
        // Not stretched across a tablet: lists read best at about the width of a phone.
        modifier = Modifier
            .widthIn(max = 640.dp)
            .fillMaxSize(),
        contentPadding = PaddingValues(bottom = 24.dp)
    ) {
        item(key = "filters") {
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.itemMotion(this).padding(start = 16.dp, end = 16.dp, top = 4.dp)
            ) {
                view.filters.forEach { filter ->
                    FilterChip(
                        selected = filter.on,
                        onClick = { actions.send(PastGamesIntent.Filter(filter.id)) },
                        label = { Text(filter.label) },
                        leadingIcon = if (filter.on) {
                            {
                                Icon(
                                    painterResource(R.drawable.ic_check),
                                    contentDescription = null,
                                    modifier = Modifier.size(FilterChipDefaults.IconSize)
                                )
                            }
                        } else {
                            null
                        }
                    )
                }
            }
        }
        if (view.message.isNotEmpty()) {
            item(key = "message") {
                Text(
                    view.message,
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.itemMotion(this).padding(vertical = 24.dp, horizontal = 20.dp)
                )
            }
        }
        view.months.forEach { month ->
            item(key = "month-${month.title}") {
                Text(
                    month.title,
                    style = MaterialTheme.typography.titleSmall,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.itemMotion(this)
                        .padding(top = 20.dp, bottom = 8.dp, start = 16.dp)
                        .semantics { heading() }
                )
            }
            finishedGames(month.games, onOpen = actions::openGame, modifier = Modifier.padding(horizontal = 16.dp))
        }
        if (view.loadingMore) {
            item(key = "loading-more") {
                Box(
                    Modifier.itemMotion(this)
                        .fillMaxWidth()
                        .padding(vertical = 16.dp),
                    contentAlignment = Alignment.Center
                ) {
                    LoadingIndicator(Modifier.size(40.dp))
                }
            }
        }
    }
}
