package kimyou.profile

import androidx.annotation.DrawableRes
import androidx.annotation.StringRes
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenuPopup
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MenuDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScaffoldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.layout
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kimyou.R
import kimyou.core.CalendarCard
import kimyou.core.FilterChip
import kimyou.core.OpponentsCard
import kimyou.core.ProfileHeader
import kimyou.core.ProfileIntent
import kimyou.core.ProfileView
import kimyou.core.RatedResults
import kimyou.core.RatingCard
import kimyou.core.ResultsCard
import kimyou.core.Trend
import kimyou.design.AboutDialog
import kimyou.design.Avatar
import kimyou.design.ConfirmDialog
import kimyou.design.OfflineLine
import kimyou.design.Skeleton
import kimyou.design.SkeletonBar
import kimyou.design.SkeletonBlock
import kimyou.design.SkeletonCircle
import kimyou.design.SkeletonFade
import kimyou.design.loss
import kimyou.design.win

/** What the profile screen can ask for. */
interface ProfileActions {
    fun send(intent: ProfileIntent)

    fun openSettings()

    fun signOut()
}

/**
 * My profile: who I am, my rating over time, and my rated games summed up in three cards (how do I
 * do, against whom, how much do I play). Settings, About and Sign out are in the ⋮ menu. The core
 * shows what it last fetched at once and checks OGS behind it; pull down to check now. It's a tab
 * on the nav bar, so it has no back arrow; the cards run under the bar and leave [bottomSpace] at
 * their end to scroll clear of it.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun ProfileScreen(view: ProfileView?, fallback: ProfileHeader?, version: String, bottomSpace: Dp, actions: ProfileActions) {
    // The bar fills once the cards scroll under it, a step above them (they're surfaceContainer),
    // so the two surfaces stay apart where they overlap. It follows the scroll position rather than
    // a scroll behaviour: the pull-to-refresh in between takes some of the scrolling a behaviour
    // counts, so it could miss the cards coming back to the top and leave the bar filled.
    val content = rememberScrollState()
    val scrolled by remember { derivedStateOf { content.value > 0 } }
    val barColor by animateColorAsState(
        if (scrolled) MaterialTheme.colorScheme.surfaceContainerHigh else TopAppBarDefaults.topAppBarColors().containerColor,
        MaterialTheme.motionScheme.defaultEffectsSpec(),
        label = "bar"
    )
    Scaffold(
        topBar = {
            Column {
                TopAppBar(
                    title = {},
                    actions = { ProfileMenu(version, actions) },
                    colors = TopAppBarDefaults.topAppBarColors(containerColor = barColor)
                )
                OfflineLine(view?.offline.orEmpty())
            }
        },
        // The cards go under the gesture bar; bottomSpace keeps their end clear.
        contentWindowInsets = ScaffoldDefaults.contentWindowInsets.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)
    ) { padding ->
        val pull = rememberPullToRefreshState()
        // The spinner answers a pull only. The profile also checks OGS quietly each time it opens
        // and after a game ends; those checks shouldn't show anything.
        var pulled by remember { mutableStateOf(false) }
        var pullSeen by remember { mutableStateOf(false) }
        val loading = view?.loading == true
        // The pull's check starts a moment after the pull, so it ends at the first finish after a start.
        LaunchedEffect(loading) {
            if (loading && pulled) pullSeen = true
            if (!loading && pullSeen) {
                pulled = false
                pullSeen = false
            }
        }
        val refreshing = pulled && loading && view?.rating != null
        PullToRefreshBox(
            isRefreshing = refreshing,
            onRefresh = {
                pulled = true
                actions.send(ProfileIntent.Refresh)
            },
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
            Column(
                Modifier
                    .widthIn(max = 640.dp)
                    .fillMaxSize()
                    .verticalScroll(content)
                    .padding(start = 16.dp, end = 16.dp, bottom = bottomSpace),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Header(view?.header ?: fallback)
                val failed = view != null && view.rating == null && !view.loading && view.message.isNotEmpty()
                if (failed) Problem(view.message, actions) else Cards(view, actions)
            }
        }
    }
}

@Composable
private fun Header(header: ProfileHeader?) {
    Row(
        Modifier.padding(bottom = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Avatar(header?.name, header?.avatar, size = 64.dp)
        if (header != null) {
            Text(
                buildAnnotatedString {
                    append(header.name)
                    if (header.flag.isNotEmpty()) {
                        append(" ")
                        withStyle(SpanStyle(fontSize = 20.sp)) { append(header.flag) }
                    }
                },
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.semantics { heading() }
            )
        }
    }
}

/**
 * The four cards. Until the profile first arrives each card holds a skeleton of its own content,
 * the same size, and the content fades in over it (SkeletonFade). A profile from the cache is
 * there from the start, so it shows without a fade, and checking OGS behind it never brings the
 * skeletons back: they show only while there's no profile at all.
 */
@Composable
private fun Cards(view: ProfileView?, actions: ProfileActions) {
    val loading = view?.rating == null
    val loadingText = stringResource(R.string.loading)
    CardSlot(loading, loadingText, { RatingSkeleton() }) { view?.rating?.let { RatingContent(it, actions) } }
    if (loading || view?.results != null) {
        CardSlot(loading, loadingText, { ResultsSkeleton() }) { view?.results?.let { ResultsContent(it) } }
    }
    if (loading || view?.opponents != null) {
        CardSlot(loading, loadingText, { OpponentsSkeleton() }) { view?.opponents?.let { OpponentsContent(it) } }
    }
    if (loading || view?.calendar != null) {
        CardSlot(loading, loadingText, { CalendarSkeleton() }) { view?.calendar?.let { CalendarContent(it) } }
    }
}

/** A card whose inside is a skeleton until [loading] is false, then its content, faded in. */
@Composable
private fun CardSlot(
    loading: Boolean,
    description: String,
    skeleton: @Composable ColumnScope.() -> Unit,
    content: @Composable ColumnScope.() -> Unit
) {
    ProfileCard {
        SkeletonFade(
            loading = loading,
            modifier = Modifier.fillMaxWidth(),
            skeleton = { Skeleton(description, Modifier.fillMaxWidth()) { Column(content = skeleton) } }
        ) {
            Column(content = content)
        }
    }
}

private val CARD_PADDING = 16.dp

/** A card: the surface the profile's charts sit on. */
@Composable
private fun ProfileCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    Column(
        modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(MaterialTheme.colorScheme.surfaceContainer)
            .padding(CARD_PADDING),
        content = content
    )
}

/** A title, with a note at the right on the same baseline. */
@Composable
private fun CardTitle(title: String, note: String, large: Boolean = false, noteColor: Color? = null) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(bottom = if (large) 12.dp else 10.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Text(
            title,
            style = if (large) MaterialTheme.typography.titleLarge else MaterialTheme.typography.titleSmall,
            maxLines = 1,
            modifier = Modifier
                .alignByBaseline()
                .semantics { heading() }
        )
        // The note takes the rest of the row, at its right edge.
        Text(
            note,
            style = MaterialTheme.typography.labelMedium,
            color = noteColor ?: MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.End,
            modifier = Modifier
                .alignByBaseline()
                .weight(1f)
        )
    }
}

@Composable
private fun RatingContent(card: RatingCard, actions: ProfileActions) {
    run {
        val trend = when (card.trend) {
            Trend.UP -> MaterialTheme.colorScheme.win
            Trend.DOWN -> MaterialTheme.colorScheme.loss
            Trend.FLAT -> MaterialTheme.colorScheme.onSurfaceVariant
        }
        CardTitle(card.title, card.change, noteColor = trend)
        RatingChart(
            card.points,
            Modifier
                .fillMaxWidth()
                .height(RATING_CHART_HEIGHT)
        )
        Spacer(Modifier.height(14.dp))
        RangeTabs(card.ranges) { actions.send(ProfileIntent.Range(it)) }
    }
}

/** 1M, 3M, 1Y, All, as a row of tabs in a pill. */
@Composable
private fun RangeTabs(ranges: List<FilterChip>, onSelect: (String) -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        ranges.forEach { range ->
            val on = range.on
            Box(
                Modifier
                    .weight(1f)
                    .height(32.dp)
                    .clip(RoundedCornerShape(16.dp))
                    .background(if (on) MaterialTheme.colorScheme.secondaryContainer else Color.Transparent)
                    .clickable { onSelect(range.id) }
                    .semantics {
                        role = Role.Tab
                        selected = on
                    },
                contentAlignment = Alignment.Center
            ) {
                Text(
                    range.label,
                    style = MaterialTheme.typography.labelLarge,
                    color = if (on) MaterialTheme.colorScheme.onSecondaryContainer else MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        }
    }
}

@Composable
private fun ResultsContent(card: ResultsCard) {
    run {
        CardTitle(card.title, card.detail, large = true)
        card.rated?.let { RatedResultsView(it) }
    }
}

@Composable
private fun RatedResultsView(rated: RatedResults) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        Waffle(rated.wonSquares, rated.lostSquares)
        Column(Modifier.weight(1f)) {
            Text(rated.winRate, style = MaterialTheme.typography.displaySmall.copy(fontSize = 32.sp, lineHeight = 38.sp))
            Text(rated.winRateLabel, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(rated.won, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.win)
            Text(rated.lost, style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.loss)
        }
    }
    CardDivider()
    CardTitle(rated.coloursTitle, rated.coloursDetail)
    ColourButterfly(rated.colours, Modifier.fillMaxWidth())
    CardDivider()
    CardTitle(rated.endingsTitle, "")
    Endings(rated.endings)
}

/** A line across the card, edge to edge. */
@Composable
private fun CardDivider() {
    HorizontalDivider(
        Modifier
            .padding(vertical = 16.dp)
            .layout { measurable, constraints ->
                // Out past the card's padding to its edges.
                val reach = CARD_PADDING.roundToPx()
                val width = constraints.maxWidth + 2 * reach
                val divider = measurable.measure(constraints.copy(minWidth = width, maxWidth = width))
                layout(constraints.maxWidth, divider.height) { divider.place(-reach, 0) }
            },
        color = MaterialTheme.colorScheme.outlineVariant
    )
}

@Composable
private fun OpponentsContent(card: OpponentsCard) {
    run {
        CardTitle(card.title, card.detail)
        Spacer(Modifier.height(4.dp))
        OpponentsChart(card, Modifier.fillMaxWidth())
        Text(
            buildAnnotatedString {
                withStyle(SpanStyle(color = MaterialTheme.colorScheme.win)) { append("● ") }
                append(card.legendWon)
                append(" · ")
                withStyle(SpanStyle(color = MaterialTheme.colorScheme.loss)) { append("● ") }
                append(card.legendLost)
                append(" · ")
                append(card.legendBars)
            },
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 10.dp)
        )
    }
}

@Composable
private fun CalendarContent(card: CalendarCard) {
    run {
        CardTitle(card.title, card.detail)
        YearCalendar(card, Modifier.fillMaxWidth())
    }
}

@Composable
private fun Problem(message: String, actions: ProfileActions) {
    Column(
        Modifier
            .fillMaxWidth()
            .padding(top = 32.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        Text(message, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
        Button(onClick = { actions.send(ProfileIntent.Refresh) }, shapes = ButtonDefaults.shapes()) {
            Text(stringResource(R.string.profile_try_again))
        }
    }
}

// Each card's skeleton, shaped and sized like its content: a bar per line of text (in the line's
// height), a block for each chart's area, a square for the waffle, circles for the rings.

/** The rating card: its title and change, the chart, the range tabs. */
@Composable
private fun RatingSkeleton() {
    SkeletonTitleRow(TITLE_SMALL_LINE, 132.dp, 96.dp, below = 10.dp)
    SkeletonBlock(
        Modifier
            .fillMaxWidth()
            .height(RATING_CHART_HEIGHT)
    )
    Spacer(Modifier.height(14.dp))
    SkeletonBlock(
        Modifier
            .fillMaxWidth()
            .height(TABS_HEIGHT),
        RoundedCornerShape(20.dp)
    )
}

/** Results: the title, the waffle with the win rate and won and lost beside it, the colour rows, the three rings. */
@Composable
private fun ResultsSkeleton() {
    SkeletonTitleRow(28.dp, 96.dp, 128.dp, below = 12.dp)
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
        SkeletonBlock(Modifier.size(WAFFLE_SIZE))
        Column(Modifier.weight(1f)) {
            SkeletonBar(56.dp, lineHeight = 38.dp)
            SkeletonBar(112.dp)
        }
        Column(horizontalAlignment = Alignment.End, verticalArrangement = Arrangement.spacedBy(4.dp)) {
            SkeletonBar(64.dp, lineHeight = 24.dp)
            SkeletonBar(64.dp, lineHeight = 24.dp)
        }
    }
    Spacer(Modifier.height(DIVIDER_ROOM))
    SkeletonTitleRow(TITLE_SMALL_LINE, 112.dp, 120.dp, below = 10.dp)
    Column(Modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
        listOf(160.dp, 190.dp).forEach { SkeletonBlock(Modifier.size(it, 20.dp)) }
    }
    Spacer(Modifier.height(DIVIDER_ROOM))
    SkeletonTitleRow(TITLE_SMALL_LINE, 104.dp, 0.dp, below = 10.dp)
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceEvenly) {
        repeat(ENDINGS) {
            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                SkeletonCircle(DONUT_SIZE)
                SkeletonBar(40.dp, Modifier.padding(top = 8.dp))
            }
        }
    }
}

/** Opponents: the title, the chart's area, the legend's line. */
@Composable
private fun OpponentsSkeleton() {
    SkeletonTitleRow(TITLE_SMALL_LINE, 88.dp, 56.dp, below = 10.dp)
    Spacer(Modifier.height(4.dp))
    SkeletonBlock(
        Modifier
            .fillMaxWidth()
            .height(OPPONENTS_HEIGHT)
    )
    SkeletonBar(240.dp, Modifier.padding(top = 10.dp))
}

/** The year: the title, the calendar's area, the two dates under it. */
@Composable
private fun CalendarSkeleton() {
    SkeletonTitleRow(TITLE_SMALL_LINE, 72.dp, 176.dp, below = 10.dp)
    SkeletonBlock(
        Modifier
            .fillMaxWidth()
            .height(CALENDAR_HEIGHT)
    )
    Row(
        Modifier
            .fillMaxWidth()
            .padding(top = 4.dp)
    ) {
        SkeletonBar(52.dp)
        Spacer(Modifier.weight(1f))
        SkeletonBar(52.dp)
    }
}

/** A card title's line: a bar where the title is, and one at the right where its note is (none if [noteWidth] is 0). */
@Composable
private fun SkeletonTitleRow(line: Dp, titleWidth: Dp, noteWidth: Dp, below: Dp) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(bottom = below)
    ) {
        SkeletonBar(titleWidth, lineHeight = line)
        Spacer(Modifier.weight(1f))
        if (noteWidth > 0.dp) SkeletonBar(noteWidth, lineHeight = line)
    }
}

private val TITLE_SMALL_LINE = 20.dp
private val RATING_CHART_HEIGHT = 140.dp
private val TABS_HEIGHT = 40.dp
private val WAFFLE_SIZE = 68.dp

/** A divider and the space around it. */
private val DIVIDER_ROOM = 33.dp
private const val ENDINGS = 3

/** ⋮: settings and about in one group, signing out apart in another, as Material's vertical menu does. */
@Composable
private fun ProfileMenu(version: String, actions: ProfileActions) {
    var open by remember { mutableStateOf(false) }
    var showingAbout by remember { mutableStateOf(false) }
    var confirmingSignOut by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(painterResource(R.drawable.ic_more_vert), contentDescription = stringResource(R.string.more_options))
        }
        val groups = listOf(
            listOf(
                MenuEntry(R.drawable.ic_settings, R.string.settings_title) { actions.openSettings() },
                MenuEntry(R.drawable.ic_info, R.string.about_kimyou) { showingAbout = true }
            ),
            listOf(MenuEntry(R.drawable.ic_logout, R.string.sign_out) { confirmingSignOut = true })
        )
        DropdownMenuPopup(expanded = open, onDismissRequest = { open = false }) {
            // As wide as the widest group, so the groups line up.
            Column(Modifier.width(IntrinsicSize.Max)) {
                groups.forEachIndexed { group, entries ->
                    if (group > 0) Spacer(Modifier.height(MenuDefaults.GroupSpacing))
                    Surface(
                        shape = MenuDefaults.groupShape(group, groups.size).shape,
                        color = MenuDefaults.groupStandardContainerColor,
                        tonalElevation = MenuDefaults.TonalElevation,
                        shadowElevation = MenuDefaults.ShadowElevation,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column {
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

/** One item in the ⋮ menu. */
private class MenuEntry(@param:DrawableRes val icon: Int, @param:StringRes val label: Int, val onClick: () -> Unit)
