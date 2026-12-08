package kimyou.game

import android.view.View
import android.view.ViewGroup
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateFloatAsState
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
import androidx.compose.foundation.verticalScroll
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
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kimyou.R
import kimyou.core.ActionButton
import kimyou.core.GameAction
import kimyou.core.GameIntent
import kimyou.core.GameResultLine
import kimyou.core.GameView
import kimyou.core.MoveNavigation
import kimyou.core.PlayerLine
import kimyou.core.StoneColor
import kimyou.design.ConfirmDialog
import kimyou.design.Stone
import kotlin.math.roundToInt
import kotlinx.coroutines.delay

/** What the game screen can ask for. */
interface GameActions {
    fun send(intent: GameIntent)

    fun openOnOgs()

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

    // The game appears in one fade, board and all, once Goban has drawn the board: not the players
    // and buttons first and the board after. Until then the loading indicator stays.
    val loaded = view?.takeIf { it.loaded }
    val reveal by revealOnceDrawn(loaded != null, boardDrawn)
    // Once loaded, the core's message is the game's; the indicator keeps "Loading the game…" while
    // the game fades in over it.
    val loadingMessage = remember { mutableStateOf("") }
    SideEffect { if (loaded == null) loadingMessage.value = view?.message.orEmpty() }
    // The title comes with the game; while it loads, the indicator says what's happening.
    val titleAlpha = when {
        loaded != null -> reveal
        stillLoading(view?.message.orEmpty()) -> 0f
        else -> 1f
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Text(
                        title(gameId, view),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.graphicsLayer { alpha = titleAlpha }
                    )
                },
                navigationIcon = {
                    IconButton(onClick = actions::back) {
                        Icon(painterResource(R.drawable.ic_arrow_back), contentDescription = stringResource(R.string.back))
                    }
                },
                actions = {
                    if (view?.result != null) {
                        // A finished game has nothing else for the menu, so its one item is a button.
                        IconButton(onClick = actions::openOnOgs) {
                            Icon(painterResource(R.drawable.ic_open_in_new), contentDescription = stringResource(R.string.open_on_ogs))
                        }
                    } else {
                        OverflowMenu(menuActions, press, onOpenOnOgs = actions::openOnOgs)
                    }
                }
            )
        }
    ) { padding ->
        Box(
            Modifier
                .fillMaxSize()
                .padding(padding)
        ) {
            // Composed while still hidden: the board only draws once it's laid out.
            if (loaded != null) Game(loaded, board, boardAspect, press, actions, Modifier.fillMaxSize().graphicsLayer { alpha = reveal })
            if (reveal < 1f) {
                Loading(
                    if (loaded != null) loadingMessage.value else view?.message.orEmpty(),
                    Modifier
                        .fillMaxSize()
                        .graphicsLayer { alpha = 1f - reveal }
                )
            }
        }
    }

    confirming?.let { button ->
        val confirm = button.confirm ?: return@let
        ConfirmDialog(
            title = confirm.title,
            text = confirm.text,
            confirmLabel = confirm.confirmLabel,
            destructive = button.destructive,
            onConfirm = { actions.send(GameIntent.Press(button.action)) },
            onDismiss = { confirming = null }
        )
    }
}

/** The loaded game: the board, with the players, navigation and buttons below it or beside it. */
@Composable
private fun Game(view: GameView, board: View, boardAspect: Float, press: (ActionButton) -> Unit, actions: GameActions, modifier: Modifier) {
    BoxWithConstraints(modifier) {
        // Wide and short (a phone on its side, a tablet, a foldable open): board beside the rest.
        val twoPanes = maxWidth >= 600.dp && maxWidth > maxHeight
        if (twoPanes) {
            Row(Modifier.fillMaxSize().padding(16.dp), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                Board(board, Modifier.fillMaxHeight().aspectRatio(boardAspect, matchHeightConstraintsFirst = true))
                Column(
                    Modifier.fillMaxHeight().widthIn(max = 480.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.Center
                ) {
                    Controls(view, press, actions)
                }
            }
        } else {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState()),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                // Not stretched across a tablet in portrait: the board stays a comfortable size.
                Column(Modifier.widthIn(max = 640.dp)) {
                    val inset = Modifier.padding(horizontal = 16.dp)
                    Box(inset) { PlayerRow(view, top = true) }
                    // Edge to edge on a phone, unlike the rest: the board is what the screen is
                    // for, and on 19x19 every point is a tap target.
                    Board(board, Modifier.fillMaxWidth().aspectRatio(boardAspect))
                    Column(inset) { Controls(view, press, actions, withPlayers = true) }
                }
            }
        }
    }
}

@Composable
private fun title(gameId: Long, view: GameView?): String {
    val opponent = view?.let { opponentLine(it).name }.orEmpty()
    return if (opponent.isEmpty()) stringResource(R.string.game_title_loading, gameId) else stringResource(R.string.game_title, opponent)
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
 * says it's drawn, the game shows anyway rather than staying behind the loading indicator.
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
        animationSpec = MaterialTheme.motionScheme.slowEffectsSpec(),
        label = "reveal"
    )
}

/** The core says "Loading the game…" while it works, and why when it can't show the game. */
private fun stillLoading(message: String): Boolean = message.isEmpty() || message.endsWith("…")

/** How long the game waits for its board before showing without it. */
private const val BOARD_WAIT_MS = 2000L

/** Before the game arrives: the loading indicator in the middle of the screen, or what went wrong. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun Loading(message: String, modifier: Modifier) {
    Column(
        modifier.padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        if (stillLoading(message)) LoadingIndicator(Modifier.size(64.dp))
        if (message.isNotEmpty()) {
            Spacer(Modifier.size(16.dp))
            Text(
                message,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier.semantics { liveRegion = LiveRegionMode.Polite }
            )
        }
    }
}

@Composable
private fun ColumnScope.Controls(view: GameView, press: (ActionButton) -> Unit, actions: GameActions, withPlayers: Boolean = false) {
    if (withPlayers) {
        PlayerRow(view, top = false)
    } else {
        PlayerRow(view, top = true)
        PlayerRow(view, top = false)
    }
    view.navigation?.let { Navigation(it, onShow = { move -> actions.send(GameIntent.ShowMove(move)) }) }
    view.result?.let { Result(it) }
    Message(view.message)
    ActionButtons(view.actions.filter { it.action !in MENU_ACTIONS }, press)
    Spacer(Modifier.size(16.dp))
}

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
    // A light wash, not a solid fill: it marks the turn (or, once the game is over, the winner)
    // without drawing the eye from the board.
    val background by animateColorAsState(
        if (line.toMove || line.winner) MaterialTheme.colorScheme.secondaryContainer.copy(alpha = TO_MOVE_ALPHA) else Color.Transparent,
        label = "to move"
    )
    val toMove = stringResource(R.string.to_move)
    Surface(
        color = background,
        contentColor = MaterialTheme.colorScheme.onSurface,
        shape = MaterialTheme.shapes.large,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp)
            .semantics(mergeDescendants = true) {}
    ) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            Stone(black = color == StoneColor.BLACK, size = 24.dp)
            Spacer(Modifier.width(12.dp))
            Text(
                line.name,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f)
            )
            if (line.toMove) {
                Text(toMove, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Spacer(Modifier.width(12.dp))
            }
            if (line.captures.isNotEmpty()) {
                Text(line.captures, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (line.clock.isNotEmpty()) {
                Text(line.clock, style = MaterialTheme.typography.titleMedium.copy(fontFamily = FontFamily.Monospace))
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
            style = MaterialTheme.typography.labelLarge,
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
private fun OverflowMenu(menuActions: List<ActionButton>, press: (ActionButton) -> Unit, onOpenOnOgs: () -> Unit) {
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
