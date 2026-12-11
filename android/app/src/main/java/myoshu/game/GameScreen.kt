package myoshu.game

import android.view.View
import android.view.ViewGroup
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Slider
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.draw.dropShadow
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.RectangleShape
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.shadow.Shadow
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.platform.LocalResources
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.DpOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.util.lerp
import androidx.compose.ui.viewinterop.AndroidView
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import myoshu.R
import myoshu.core.ActionButton
import myoshu.core.GameAction
import myoshu.core.GameIntent
import myoshu.core.GameResultLine
import myoshu.core.GameView
import myoshu.core.MoveNavigation
import myoshu.core.PlayerLine
import myoshu.core.ReviewDownload
import myoshu.core.ReviewIntent
import myoshu.core.ReviewView
import myoshu.core.StoneColor
import myoshu.design.ConfirmDialog
import myoshu.design.FADE_IN_MS
import myoshu.design.FADE_OUT_MS
import myoshu.design.OfflineLine
import myoshu.design.REVEAL_MS
import myoshu.design.SKELETON_SHARE
import myoshu.design.Stone
import myoshu.design.Unfold

/** What the game screen can ask for. */
interface GameActions {
    fun send(intent: GameIntent)

    fun openOnOgs()

    /** Saves the game's SGF, as OGS sends it, to Downloads. */
    suspend fun downloadSgf(): SgfDownload

    /** Saves the review's SGF, which the core writes, to Downloads as [fileName]. */
    suspend fun downloadReviewSgf(fileName: String): SgfDownload

    fun back()
}

/**
 * One game. The board is the core's WebView, drawn by Goban; everything around it is native and
 * comes from the core's view: the players and clocks, the move navigation, the message, and the
 * buttons. Pass and Resign are in the overflow menu, away from the buttons used every move.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GameScreen(gameId: Long, view: GameView?, board: View, boardAspect: Float, boardDrawn: Boolean, actions: GameActions) {
    var confirming by remember { mutableStateOf<ActionButton?>(null) }
    val press = { button: ActionButton ->
        if (button.confirm != null) confirming = button else actions.send(GameIntent.Press(button.action))
    }
    val menuActions = view?.actions?.filter { it.action in MENU_ACTIONS }.orEmpty()

    // Until the game is loaded and Goban has drawn its board, a skeleton of the screen stands in;
    // then the game fades in over it in one go, board and all.
    val loaded = view?.takeIf { it.loaded }
    val unavailable = view?.message?.takeIf { loaded == null && !stillLoading(it) }
    val reveal by revealOnceDrawn(loaded != null, boardDrawn)
    // Once loaded, the core's message is the game's; the skeleton keeps "Loading the game…" for
    // screen readers while the game fades in over it.
    val loadingMessage = remember { mutableStateOf("") }
    SideEffect { if (loaded == null) loadingMessage.value = view?.message.orEmpty() }
    // The title comes with the game; while it loads, the skeleton says what's happening.
    val titleAlpha = if (unavailable != null) 1f else reveal

    // Where the top bar and the board end, in root pixels: the chat sheet reaches up to them.
    var topBarBottom by remember { mutableFloatStateOf(0f) }
    var boardBottom by remember { mutableStateOf<Float?>(null) }
    val chat = loaded?.chat
    BackHandler(enabled = chat?.open == true) { actions.send(GameIntent.CloseChat) }

    val snackbar = remember { SnackbarHostState() }
    val downloadSgf = rememberSgfDownload(actions, snackbar)
    // In a review, Download SGF asks first: with the review, or just the game as OGS has it.
    var choosingSgf by remember { mutableStateOf(false) }
    ReviewNotices(loaded?.review, snackbar)

    // The bar fills once the game scrolls under it, on screens too short to show it all.
    val scroll = TopAppBarDefaults.pinnedScrollBehavior()
    Box(Modifier.fillMaxSize()) {
        Scaffold(
            modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
            snackbarHost = { SnackbarHost(snackbar) },
            topBar = {
                Column(Modifier.onGloballyPositioned { topBarBottom = it.boundsInRoot().bottom }) {
                    TopAppBar(
                        title = { GameTitle(gameId, view, loaded, Modifier.graphicsLayer { alpha = titleAlpha }) },
                        navigationIcon = {
                            IconButton(onClick = actions::back) {
                                Icon(painterResource(R.drawable.ic_arrow_back), contentDescription = stringResource(R.string.back))
                            }
                        },
                        actions = {
                            chat?.let { ChatButton(it, actions::send) }
                            // Only a finished game's SGF can be downloaded: one in play is still changing.
                            OverflowMenu(
                                menuActions,
                                press,
                                onOpenOnOgs = actions::openOnOgs,
                                onDownloadSgf = {
                                    if (loaded?.review != null) choosingSgf = true else downloadSgf(null)
                                }.takeIf { view?.result != null }
                            )
                        },
                        scrollBehavior = scroll
                    )
                    OfflineLine(view?.offline.orEmpty())
                }
            }
        ) { padding ->
            Box(
                Modifier
                    .fillMaxSize()
                    .padding(padding)
            ) {
                if (unavailable != null) {
                    Unavailable(unavailable, Modifier.fillMaxSize())
                } else {
                    // The skeleton fades out over the first half of the game's fade in. The players and
                    // navigation have no background of their own, so left at full strength it would show
                    // through behind their text and then vanish at the end.
                    if (reveal < SKELETON_SHARE) {
                        val alpha = 1f - reveal / SKELETON_SHARE
                        GameSkeleton(boardAspect, loadingMessage.value, Modifier.fillMaxSize().graphicsLayer { this.alpha = alpha })
                    }
                    // Composed while still hidden: the board only draws once it's laid out. Never quite
                    // transparent: Android skips drawing a layer at alpha 0, and the WebView's first
                    // draw is slow enough to swallow the start of the fade.
                    if (loaded != null) {
                        val alpha = reveal.coerceAtLeast(WAITING_ALPHA)
                        Game(
                            loaded,
                            board,
                            boardAspect,
                            press,
                            actions,
                            Modifier.fillMaxSize().graphicsLayer { this.alpha = alpha },
                            onBoardPlaced = { boardBottom = it }
                        )
                    }
                }
            }
        }
        // Over the whole screen, not inside the Scaffold's padding: the sheet goes down to the
        // bottom edge, behind the navigation bar.
        chat?.let { ChatSheet(it, boardBottom, topBarBottom, loaded.navigation?.latest, actions::send) }
        loaded?.review?.let { ReviewTree(it, boardBottom, topBarBottom, actions::send) }
    }

    loaded?.review?.download?.takeIf { choosingSgf }?.let { download ->
        SgfChoice(
            download,
            choose = { review ->
                choosingSgf = false
                downloadSgf(download.takeIf { review })
            },
            dismiss = { choosingSgf = false }
        )
    }

    confirming?.let { button -> ConfirmAction(button, actions, onDismiss = { confirming = null }) }
}

/** Asks before an action that says to, such as resigning. */
@Composable
private fun ConfirmAction(button: ActionButton, actions: GameActions, onDismiss: () -> Unit) {
    val confirm = button.confirm ?: return
    ConfirmDialog(
        title = confirm.title,
        text = confirm.text,
        confirmLabel = confirm.confirmLabel,
        destructive = button.destructive,
        onConfirm = { actions.send(GameIntent.Press(button.action)) },
        onDismiss = onDismiss
    )
}

/** The loaded game: the board, with the players, navigation and buttons below it or beside it (GameLayout). */
@Composable
private fun Game(
    view: GameView,
    board: View,
    boardAspect: Float,
    press: (ActionButton) -> Unit,
    actions: GameActions,
    modifier: Modifier,
    onBoardPlaced: (bottom: Float) -> Unit
) {
    GameLayout(
        boardAspect,
        modifier,
        board = {
            Box(it.boardShadow().onGloballyPositioned { placed -> onBoardPlaced(placed.boundsInRoot().bottom) }) {
                Board(board, Modifier.fillMaxSize())
                // Anchored to the board, so the popup can sit over the held point.
                val marking = view.review?.marking
                val place = view.markingAt
                if (marking != null && place != null) MarksPopup(marking, place, actions::send)
            }
        },
        player = { top -> PlayerRow(view, top) },
        floating = view.review?.let { review -> { ReviewToolbar(review, actions::send) } }
    ) {
        val review = view.review
        val navigation = view.navigation
        if (review != null && navigation != null) {
            ReviewControls(review, navigation, actions::send, hasTrailing = review.hasTree) {
                if (review.hasTree) TreeButton(open = review.tree != null, actions::send)
            }
        } else {
            navigation?.let { Navigation(it, onShow = { move -> actions.send(GameIntent.ShowMove(move)) }) }
            Unfold(view.result) { result -> result?.let { Result(it) } }
        }
        Unfold(view.message) { Message(it) }
        Unfold(view.actions.filter { it.action !in MENU_ACTIONS }) { ActionButtons(it, press) }
    }
}

/** The review's tree sheet, which back closes. */
@Composable
private fun ReviewTree(review: ReviewView, boardBottom: Float?, topBarBottom: Float, send: (GameIntent) -> Unit) {
    BackHandler(enabled = review.tree != null) { send(ReviewIntent.CloseTree) }
    TreeSheet(review.tree, boardBottom, topBarBottom, send)
}

/** "kiran vs nakade"; in a review, the result under it: "Lost by resignation · 3 Dec". */
@Composable
private fun GameTitle(gameId: Long, view: GameView?, loaded: GameView?, modifier: Modifier) {
    Column(modifier) {
        Text(title(gameId, view), maxLines = 1, overflow = TextOverflow.Ellipsis)
        // In a review the result moves up here, out of the way of the board.
        val result = loaded?.result?.takeIf { loaded.review != null }
        if (result != null) {
            Text(
                stringResource(R.string.game_subtitle, result.text, result.date),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

/** The review's notices ("Not there: it would have no liberties") are brief: a snackbar each. */
@Composable
private fun ReviewNotices(review: ReviewView?, snackbar: SnackbarHostState) {
    val noticeId = review?.noticeId ?: 0
    val notice by rememberUpdatedState(review?.notice.orEmpty())
    LaunchedEffect(noticeId) {
        if (noticeId > 0 && notice.isNotEmpty()) {
            snackbar.currentSnackbarData?.dismiss()
            snackbar.showSnackbar(notice)
        }
    }
}

@Composable
private fun title(gameId: Long, view: GameView?): String {
    val opponent = view?.let { opponentLine(it).name }.orEmpty()
    // The bottom player first: me, or Black when watching.
    val me = view?.player(bottomColor(view))?.name.orEmpty()
    return if (opponent.isEmpty() || me.isEmpty()) {
        stringResource(R.string.game_title_loading, gameId)
    } else {
        stringResource(R.string.game_title, me, opponent)
    }
}

/** The players, top and bottom: me at the bottom, nearest the buttons; when watching, Black. */
private fun bottomColor(view: GameView): StoneColor = view.myColor ?: StoneColor.BLACK

private fun opponentLine(view: GameView): PlayerLine = view.player(
    if (bottomColor(view) ==
        StoneColor.BLACK
    ) {
        StoneColor.WHITE
    } else {
        StoneColor.BLACK
    }
)

/**
 * How far the loaded game has faded in: from 0 until the board is drawn, to 1. If the board never
 * says it's drawn, the game shows anyway rather than staying behind the skeleton.
 */
@Composable
private fun revealOnceDrawn(loaded: Boolean, boardDrawn: Boolean): State<Float> {
    var waitedForBoard by remember { mutableStateOf(false) }
    LaunchedEffect(loaded) {
        waitedForBoard = false
        if (loaded) {
            delay(BOARD_WAIT_MS)
            waitedForBoard = true
        }
    }
    return animateFloatAsState(
        if (loaded && (boardDrawn || waitedForBoard)) 1f else 0f,
        // Gentler than Material's quick skeleton fade: by now the wait is over, and the skeleton
        // lines up with the game, so a slower fade reads as the shapes filling in, not as lag.
        animationSpec = tween(REVEAL_MS, easing = FastOutSlowInEasing),
        label = "reveal"
    )
}

/** The core says "Loading the game…" while it works, and why when it can't show the game. */
private fun stillLoading(message: String): Boolean = message.isEmpty() || message.endsWith("…")

/** The game's opacity while it waits behind the skeleton: too faint to see, but drawn. */
private const val WAITING_ALPHA = 0.01f

/** How long the game waits for its board before showing without it. */
private const val BOARD_WAIT_MS = 2000L

/** Why the game can't be shown (a board size Goban doesn't draw, or OGS refusing it). */
@Composable
private fun Unavailable(message: String, modifier: Modifier) {
    Box(modifier.padding(24.dp), contentAlignment = Alignment.Center) {
        Text(
            message,
            style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = TextAlign.Center,
            modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
        )
    }
}

/**
 * A soft contact shadow under the board, so it sits on the screen like a board on a table. Drawn
 * behind it, so the wood hides all but the part below, and the rows that follow draw over it. Warm
 * and light on a light screen, where it lifts the board; deeper on a dark one, where it barely shows.
 */
@Composable
private fun Modifier.boardShadow(): Modifier {
    val colours = MaterialTheme.colorScheme
    // On a dark screen a shadow is barely darker than the screen: deeper, and further, to show.
    val shadow = if (colours.surface.luminance() < HALF) {
        Shadow(radius = 18.dp, color = Color.Black.copy(alpha = 0.85f), spread = (-2).dp, offset = DpOffset(0.dp, 10.dp))
    } else {
        Shadow(radius = 16.dp, color = colours.onSurface.copy(alpha = 0.45f), spread = (-2).dp, offset = DpOffset(0.dp, 8.dp))
    }
    return dropShadow(RectangleShape, shadow)
}

private const val HALF = 0.5f

/** The WebView with the board. A new WebView can replace it (if Android killed the old one's renderer). */
@Composable
private fun Board(board: View, modifier: Modifier) {
    val label = stringResource(R.string.game_board_label)
    key(board) {
        AndroidView(
            factory = {
                // The same view moves between screens and replacements; it can only have one parent.
                (board.parent as? ViewGroup)?.removeView(board)
                board
            },
            onRelease = { (it.parent as? ViewGroup)?.removeView(it) },
            modifier = modifier.semantics { contentDescription = label }
        )
    }
}

private const val TO_MOVE_ALPHA = 0.4f

@Composable
private fun PlayerRow(view: GameView, top: Boolean) {
    val color = if (top) {
        if (bottomColor(view) == StoneColor.BLACK) StoneColor.WHITE else StoneColor.BLACK
    } else {
        bottomColor(view)
    }
    val line = view.player(color)
    // A review has more under the board, so its rows are a little tighter.
    val review = view.review != null
    // A light wash, not a solid fill: it marks the turn (or, once the game is over, the winner)
    // without drawing the eye from the board. When the turn passes it draws back into this
    // player's stone as it grows out of the other's, so the turn is seen going across.
    val reach by animateFloatAsState(
        if (line.toMove || line.winner) 1f else 0f,
        MaterialTheme.motionScheme.slowSpatialSpec(),
        label = "turn"
    )
    val wash = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = TO_MOVE_ALPHA)
    val shape = MaterialTheme.shapes.large
    val toMove = stringResource(R.string.to_move)
    Surface(
        color = Color.Transparent,
        contentColor = MaterialTheme.colorScheme.onSurface,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = if (review) 2.dp else 6.dp)
            .drawBehind { drawTurnWash(reach, wash, shape) }
            // The wash and bold name show the turn; TalkBack says it.
            .semantics(mergeDescendants = true) { if (line.toMove) stateDescription = toMove }
    ) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = if (review) 8.dp else 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Stone(black = color == StoneColor.BLACK, size = 24.dp)
            Spacer(Modifier.width(12.dp))
            // The player to move in bold, alongside the wash.
            Text(
                line.name,
                style = MaterialTheme.typography.titleMedium.let { if (line.toMove) it.copy(fontWeight = FontWeight.Bold) else it },
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            // In a review the result is in the top bar; the winner's row says so too.
            if (line.winner && review) {
                Surface(
                    color = MaterialTheme.colorScheme.tertiaryContainer,
                    contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                    shape = CircleShape
                ) {
                    Row(Modifier.padding(horizontal = 8.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(painterResource(R.drawable.ic_trophy), contentDescription = null, Modifier.size(14.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(stringResource(R.string.won), style = MaterialTheme.typography.labelMedium)
                    }
                }
                Spacer(Modifier.width(12.dp))
            }
            if (line.captures.isNotEmpty()) {
                Text(line.captures, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (line.clock.isNotEmpty()) {
                // Tabular figures: every digit the same width, so the clock doesn't shift as it changes.
                Text(line.clock, style = MaterialTheme.typography.titleMedium.copy(fontFeatureSettings = TABULAR))
            }
        }
    }
}

/**
 * First, previous, where we are, next, latest, under the board. A plain row, not a toolbar
 * container: nothing scrolls behind it, and the screen already has enough filled shapes. In a
 * finished game a slider above it jumps through the game.
 */
@Composable
private fun Navigation(navigation: MoveNavigation, onShow: (Int) -> Unit) {
    if (navigation.slider && navigation.latest > 0) {
        val label = stringResource(R.string.move_slider)
        Slider(
            value = navigation.shown.toFloat(),
            onValueChange = { value ->
                val move = value.roundToInt()
                if (move != navigation.shown) onShow(move)
            },
            valueRange = 0f..navigation.latest.toFloat(),
            modifier = Modifier
                .fillMaxWidth()
                .padding(top = 8.dp)
                .semantics { contentDescription = label }
        )
    }
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
        verticalAlignment = Alignment.CenterVertically
    ) {
        NavigationButton(R.drawable.ic_first_page, R.string.first_move, navigation.canGoBack) { onShow(0) }
        NavigationButton(R.drawable.ic_chevron_left, R.string.previous_move, navigation.canGoBack) { onShow(navigation.shown - 1) }
        val spoken = stringResource(R.string.move_position_spoken, navigation.shown, navigation.latest)
        Text(
            stringResource(R.string.move_position, navigation.shown, navigation.latest),
            style = MaterialTheme.typography.labelLarge.copy(fontFeatureSettings = TABULAR),
            textAlign = TextAlign.Center,
            // Wide enough for "Move 999/999", so the arrows stay put as the numbers change.
            modifier = Modifier
                .widthIn(min = 112.dp)
                .semantics {
                    contentDescription = spoken
                    liveRegion = LiveRegionMode.Polite
                }
        )
        NavigationButton(R.drawable.ic_chevron_right, R.string.next_move, navigation.canGoForward) { onShow(navigation.shown + 1) }
        NavigationButton(R.drawable.ic_last_page, R.string.latest_move, navigation.canGoForward) { onShow(navigation.latest) }
    }
}

@Composable
private fun NavigationButton(icon: Int, label: Int, enabled: Boolean, onClick: () -> Unit) {
    IconButton(onClick = onClick, enabled = enabled) {
        Icon(painterResource(icon), contentDescription = stringResource(label))
    }
}

/** How the game ended, from my side, and when: "Won by resignation", "3 Dec". */
@Composable
private fun Result(result: GameResultLine) {
    Surface(
        color = MaterialTheme.colorScheme.tertiaryContainer,
        contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
        shape = MaterialTheme.shapes.large,
        modifier = Modifier
            .fillMaxWidth()
            .padding(top = 12.dp)
            .semantics(mergeDescendants = true) { liveRegion = LiveRegionMode.Polite }
    ) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(result.text, style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
            Text(result.date, style = MaterialTheme.typography.bodyMedium)
        }
    }
}

@Composable
private fun Message(text: String) {
    if (text.isEmpty()) return
    Text(
        text,
        style = MaterialTheme.typography.bodyLarge,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp)
            .semantics { liveRegion = LiveRegionMode.Polite }
    )
}

/**
 * The core's buttons, all the same size side by side (Submit and Cancel, Accept and Resume): the
 * primary one filled, Cancel outlined, the rest tonal.
 */
@Composable
private fun ActionButtons(buttons: List<ActionButton>, press: (ActionButton) -> Unit) {
    if (buttons.isEmpty()) return
    val height = ButtonDefaults.MediumContainerHeight
    FlowRow(
        Modifier.fillMaxWidth().padding(top = 8.dp),
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        buttons.forEach { button ->
            val modifier = Modifier
                .heightIn(min = height)
                .weight(1f)
            val padding = ButtonDefaults.contentPaddingFor(height)
            val onClick = { press(button) }
            val label: @Composable () -> Unit = { Text(button.label, style = ButtonDefaults.textStyleFor(height)) }
            val shapes = ButtonDefaults.shapes()
            when {
                button.primary -> Button(onClick = onClick, modifier = modifier, shapes = shapes, contentPadding = padding) { label() }

                button.action == GameAction.CANCEL ->
                    OutlinedButton(onClick = onClick, modifier = modifier, shapes = shapes, contentPadding = padding) { label() }

                else -> FilledTonalButton(onClick = onClick, modifier = modifier, shapes = shapes, contentPadding = padding) { label() }
            }
        }
    }
}

/**
 * Pass and Resign go in the overflow menu, away from the board and the buttons used every move:
 * both are rare, and both end or move the game on. Each still asks to confirm.
 */
private val MENU_ACTIONS = setOf(GameAction.PASS, GameAction.RESIGN)

@Composable
private fun OverflowMenu(
    menuActions: List<ActionButton>,
    press: (ActionButton) -> Unit,
    onOpenOnOgs: () -> Unit,
    onDownloadSgf: (() -> Unit)?
) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) {
            Icon(painterResource(R.drawable.ic_more_vert), contentDescription = stringResource(R.string.more_options))
        }
        DropdownMenu(expanded = open, onDismissRequest = { open = false }) {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.open_on_ogs)) },
                leadingIcon = { Icon(painterResource(R.drawable.ic_open_in_new), contentDescription = null) },
                onClick = {
                    open = false
                    onOpenOnOgs()
                }
            )
            onDownloadSgf?.let { download ->
                DropdownMenuItem(
                    text = { Text(stringResource(R.string.download_sgf)) },
                    leadingIcon = { Icon(painterResource(R.drawable.ic_download), contentDescription = null) },
                    onClick = {
                        open = false
                        download()
                    }
                )
            }
            menuActions.forEach { button ->
                DropdownMenuItem(
                    text = {
                        Text(button.label, color = if (button.destructive) MaterialTheme.colorScheme.error else Color.Unspecified)
                    },
                    onClick = {
                        open = false
                        press(button)
                    }
                )
            }
        }
    }
}

/** Allo's tabular figures, for numbers that change in place. */
private const val TABULAR = "tnum"

/**
 * The turn's wash, [reach] of the way from a disc around the player's stone to the whole row. It
 * fades as it shrinks into the stone, so it is gone once it gets there.
 */
private fun DrawScope.drawTurnWash(reach: Float, wash: Color, shape: Shape) {
    if (reach <= 0f) return
    val width = lerp(size.height, size.width, reach.coerceIn(0f, 1f))
    val outline = shape.createOutline(Size(width, size.height), layoutDirection, this)
    val alpha = (reach / WASH_FADE_REACH).coerceAtMost(1f)
    // Grown from the start edge: the stone's side.
    val left = if (layoutDirection == LayoutDirection.Ltr) 0f else size.width - width
    translate(left = left) { drawOutline(outline, wash.copy(alpha = wash.alpha * alpha)) }
}

/** How far the wash reaches before it is at full strength, as a share of the row. */
private const val WASH_FADE_REACH = 0.3f

/** Downloads the game's SGF, then says in a snackbar how it went. */
@Composable
private fun rememberSgfDownload(actions: GameActions, snackbar: SnackbarHostState): (review: ReviewDownload?) -> Unit {
    val scope = rememberCoroutineScope()
    val resources = LocalResources.current
    return { review ->
        scope.launch {
            val result = if (review != null) actions.downloadReviewSgf(review.fileName) else actions.downloadSgf()
            val message = when (result) {
                is SgfDownload.Saved -> resources.getString(R.string.sgf_saved, result.name)
                SgfDownload.Refused -> resources.getString(R.string.sgf_refused)
                SgfDownload.Failed -> resources.getString(R.string.sgf_failed)
                SgfDownload.NotWritten -> resources.getString(R.string.sgf_not_written)
            }
            snackbar.showSnackbar(message)
        }
    }
}

/**
 * Which SGF to download from a review: with the review (its variations, notes, ratings and marks,
 * written on the phone), or just the game, as OGS has it. With nothing added yet, only the game.
 */
@Composable
private fun SgfChoice(download: ReviewDownload, choose: (review: Boolean) -> Unit, dismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = dismiss,
        icon = { Icon(painterResource(R.drawable.ic_download), contentDescription = null) },
        title = { Text(stringResource(R.string.download_sgf)) },
        text = {
            Column {
                SgfOption(stringResource(R.string.sgf_with_review), download.summary, enabled = download.enabled) { choose(true) }
                SgfOption(stringResource(R.string.sgf_just_game), stringResource(R.string.sgf_just_game_detail), enabled = true) {
                    choose(false)
                }
            }
        },
        confirmButton = {},
        dismissButton = { TextButton(onClick = dismiss) { Text(stringResource(R.string.note_cancel)) } }
    )
}

@Composable
private fun SgfOption(title: String, detail: String, enabled: Boolean, onClick: () -> Unit) {
    val alpha = if (enabled) 1f else DISABLED_OPTION_ALPHA
    Column(
        Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.medium)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 8.dp, vertical = 12.dp)
            .graphicsLayer { this.alpha = alpha }
    ) {
        Text(title, style = MaterialTheme.typography.titleSmall)
        Text(detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

private const val DISABLED_OPTION_ALPHA = 0.38f

/** How downloading a game's SGF went. */
sealed interface SgfDownload {
    /** Saved to Downloads, under [name]. */
    data class Saved(val name: String) : SgfDownload

    /** OGS wouldn't send it. */
    data object Refused : SgfDownload

    /** OGS couldn't be reached, or the file couldn't be written. */
    data object Failed : SgfDownload

    /** A review's SGF, made on the phone, couldn't be made or written. */
    data object NotWritten : SgfDownload
}
