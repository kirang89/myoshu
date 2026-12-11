package myoshu.challenges

import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyListState
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.ExtendedFloatingActionButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.dp
import myoshu.R
import myoshu.core.NewGameIntent
import myoshu.core.NewGameView
import myoshu.core.OpenChallengeEntry
import myoshu.core.StoneColor
import myoshu.design.ConfirmDialog
import myoshu.design.EitherStone
import myoshu.design.OfflineLine
import myoshu.design.Skeleton
import myoshu.design.SkeletonChips
import myoshu.design.SkeletonFade
import myoshu.design.SkeletonRow
import myoshu.design.Stone
import myoshu.design.itemMotion

/** What the New game screen can ask for. */
interface NewGameActions {
    fun send(intent: NewGameIntent)

    /** An accepted challenge started this game. */
    fun gameStarted(gameId: Long)

    fun createChallenge()

    fun back()
}

/**
 * Open correspondence challenges I can accept, newest first, narrowed by the filter chips. Tapping
 * one asks with the game's full terms before accepting; Create challenge posts my own instead.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun NewGameScreen(view: NewGameView?, actions: NewGameActions) {
    var confirming by remember { mutableStateOf<OpenChallengeEntry?>(null) }
    val list = rememberLazyListState()
    // As on the games list: the button says what it does until the list scrolls, then shrinks to its icon.
    val atTop by remember { derivedStateOf { list.firstVisibleItemIndex == 0 } }
    val started = view?.started
    LaunchedEffect(started) {
        if (started != null) actions.gameStarted(started)
    }

    // The bar fills once the list scrolls under it. It follows the list's position rather than a
    // scroll behaviour, because challenges come and go on their own, moving the list unscrolled.
    val scrolled by remember { derivedStateOf { list.firstVisibleItemIndex > 0 || list.firstVisibleItemScrollOffset > 0 } }
    val barColor by animateColorAsState(
        if (scrolled) MaterialTheme.colorScheme.surfaceContainer else TopAppBarDefaults.topAppBarColors().containerColor,
        MaterialTheme.motionScheme.defaultEffectsSpec(),
        label = "bar"
    )
    Scaffold(
        topBar = {
            Column {
                TopAppBar(
                    title = { Text(stringResource(R.string.new_game_title)) },
                    navigationIcon = {
                        IconButton(onClick = actions::back) {
                            Icon(painterResource(R.drawable.ic_arrow_back), contentDescription = stringResource(R.string.back))
                        }
                    },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = barColor)
                )
                OfflineLine(view?.offline.orEmpty())
            }
        },
        floatingActionButton = {
            ExtendedFloatingActionButton(
                onClick = actions::createChallenge,
                expanded = atTop,
                icon = { Icon(painterResource(R.drawable.ic_add), contentDescription = null) },
                text = { Text(stringResource(R.string.create_challenge)) }
            )
        }
    ) { padding ->
        SkeletonFade(
            loading = view == null || view.loading,
            modifier = Modifier
                .fillMaxSize()
                .padding(padding),
            skeleton = { ChallengesSkeleton() }
        ) {
            if (view != null) ChallengeList(view, actions, list) { confirming = it }
        }
    }

    confirming?.let { challenge ->
        ConfirmDialog(
            title = challenge.confirm.title,
            text = challenge.confirm.text,
            confirmLabel = challenge.confirm.confirmLabel,
            destructive = false,
            onConfirm = { actions.send(NewGameIntent.Accept(challenge.challengeId)) },
            onDismiss = { confirming = null }
        )
    }
}

/** The list's shape while it loads: the filter chips, then a screenful of challenges. */
@Composable
private fun ChallengesSkeleton() {
    Skeleton(stringResource(R.string.loading), Modifier.widthIn(max = 640.dp).fillMaxSize()) {
        Column {
            SkeletonChips(listOf(64.dp, 80.dp, 80.dp, 80.dp), Modifier.padding(start = 16.dp, end = 16.dp, top = 4.dp))
            repeat(SKELETON_ROWS) { SkeletonRow(it, SKELETON_ROWS, Modifier.padding(horizontal = 16.dp)) }
        }
    }
}

private const val SKELETON_ROWS = 8

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun ChallengeList(view: NewGameView, actions: NewGameActions, list: LazyListState, confirm: (OpenChallengeEntry) -> Unit) {
    LazyColumn(
        state = list,
        modifier = Modifier
            .widthIn(max = 640.dp)
            .fillMaxSize(),
        // Room at the bottom for the Create challenge button. The side margin is each item's, so
        // the filter row can scroll to the screen's edges.
        contentPadding = PaddingValues(bottom = 96.dp)
    ) {
        item(key = "filters") {
            // One row that scrolls sideways, so ticking a chip (which widens it) never moves the others to another line.
            Row(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                modifier = Modifier.itemMotion(this)
                    .horizontalScroll(rememberScrollState())
                    .padding(start = 16.dp, end = 16.dp, top = 4.dp)
            ) {
                view.filters.forEach { filter ->
                    FilterChip(
                        selected = filter.on,
                        onClick = { actions.send(NewGameIntent.ToggleFilter(filter.id)) },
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
        itemsIndexed(view.challenges, key = { _, challenge -> challenge.challengeId }) { index, challenge ->
            ChallengeRow(
                challenge,
                index,
                view.challenges.size,
                accepting = view.accepting == challenge.challengeId,
                Modifier.itemMotion(this)
            ) {
                if (view.accepting == null) confirm(challenge)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun ChallengeRow(
    challenge: OpenChallengeEntry,
    index: Int,
    count: Int,
    accepting: Boolean,
    modifier: Modifier,
    onClick: () -> Unit
) {
    val colour = stringResource(
        when (challenge.myColor) {
            StoneColor.BLACK -> R.string.you_play_black_stone
            StoneColor.WHITE -> R.string.you_play_white_stone
            null -> R.string.colour_by_rank
        }
    )
    SegmentedListItem(
        onClick = onClick,
        shapes = ListItemDefaults.segmentedShapes(index = index, count = count),
        modifier = modifier.padding(start = 16.dp, end = 16.dp, bottom = ListItemDefaults.SegmentedGap),
        leadingContent = {
            // The stone is the colour I'd play; screen readers hear it said.
            Box(Modifier.semantics { contentDescription = colour }) {
                when (challenge.myColor) {
                    null -> EitherStone(size = 28.dp)
                    else -> Stone(black = challenge.myColor == StoneColor.BLACK, size = 28.dp, grain = challenge.challengeId)
                }
            }
        },
        trailingContent = if (accepting) {
            { LoadingIndicator(Modifier.size(32.dp)) }
        } else {
            null
        },
        supportingContent = { Text(challenge.details, maxLines = 1, overflow = TextOverflow.Ellipsis) }
    ) {
        Text(
            buildAnnotatedString {
                append(challenge.opponent)
                append(' ')
                withStyle(SpanStyle(color = MaterialTheme.colorScheme.onSurfaceVariant)) { append(challenge.rank) }
            },
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}
