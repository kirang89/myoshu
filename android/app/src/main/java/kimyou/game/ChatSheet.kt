package kimyou.game

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.isImeVisible
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.InputChipDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextField
import androidx.compose.material3.TextFieldDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kimyou.R
import kimyou.core.ChatLine
import kimyou.core.ChatMove
import kimyou.core.GameChat
import kimyou.core.GameIntent

/** The chat button for the top bar: the number of new messages on it, as a badge. */
@Composable
internal fun ChatButton(chat: GameChat, send: (GameIntent) -> Unit) {
    val unread = chat.unread
    val description = if (unread > 0) pluralStringResource(R.plurals.chat_unread, unread, unread) else stringResource(R.string.chat)
    IconButton(
        onClick = { send(if (chat.open) GameIntent.CloseChat else GameIntent.OpenChat) },
        modifier = Modifier.semantics { contentDescription = description }
    ) {
        BadgedBox(
            badge = { if (unread > 0) Badge { Text(if (unread > MAX_BADGE) "$MAX_BADGE+" else unread.toString()) } },
            modifier = Modifier.clearAndSetSemantics {}
        ) {
            // 20dp rather than the usual 24: a closed bubble at full size outweighs the open back arrow and
            // the dots beside it.
            Icon(painterResource(R.drawable.ic_chat), contentDescription = null, modifier = Modifier.size(20.dp))
        }
    }
}

private const val MAX_BADGE = 99

/**
 * The chat, in a sheet over the bottom of the screen. Half open, it stops at the board's bottom
 * edge, so the whole board stays in view and can still be tapped; dragged up, or while typing, it
 * reaches the top bar. [boardBottom] and [topBarBottom] are in root pixels; until the board has
 * been laid out, the sheet opens to half the screen.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun ChatSheet(chat: GameChat, boardBottom: Float?, topBarBottom: Float, latestMove: Int?, send: (GameIntent) -> Unit) {
    var expanded by rememberSaveable { mutableStateOf(false) }
    // Kept here, outside the sheet's content, so a message half written survives closing the chat.
    var draft by rememberSaveable { mutableStateOf("") }
    val focus = LocalFocusManager.current
    LaunchedEffect(chat.open) {
        if (!chat.open) {
            expanded = false
            focus.clearFocus()
        }
    }
    val typing = WindowInsets.isImeVisible
    val density = LocalDensity.current
    // Above the keyboard when it's up; the sheet itself stays clear of the navigation bar.
    BoxWithConstraints(Modifier.fillMaxSize().imePadding()) {
        val full = (maxHeight - with(density) { topBarBottom.toDp() }).coerceAtLeast(MIN_HALF)
        val half =
            (boardBottom?.let { maxHeight - with(density) { it.toDp() } } ?: (maxHeight / 2)).coerceIn(MIN_HALF.coerceAtMost(full), full)
        val height by animateDpAsState(
            if (expanded || typing) full else half,
            MaterialTheme.motionScheme.defaultSpatialSpec(),
            label = "chat height"
        )
        AnimatedVisibility(
            chat.open,
            Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically(MaterialTheme.motionScheme.defaultSpatialSpec()) { it },
            exit = slideOutVertically(MaterialTheme.motionScheme.fastSpatialSpec()) { it }
        ) {
            Surface(
                modifier = Modifier.fillMaxWidth().height(height),
                shape = RoundedCornerShape(topStart = SHEET_CORNER, topEnd = SHEET_CORNER),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                shadowElevation = 3.dp
            ) {
                Column(Modifier.navigationBarsPadding()) {
                    SheetTop(
                        chat.title,
                        expanded,
                        labels = SheetLabels(
                            expand = stringResource(R.string.expand_chat),
                            shrink = stringResource(R.string.shrink_chat),
                            close = stringResource(R.string.close_chat)
                        ),
                        toggle = {
                            if (expanded) focus.clearFocus()
                            expanded = !expanded
                        },
                        dragged = { up ->
                            when {
                                up -> expanded = true

                                expanded -> {
                                    focus.clearFocus()
                                    expanded = false
                                }

                                else -> send(GameIntent.CloseChat)
                            }
                        },
                        close = { send(GameIntent.CloseChat) }
                    )
                    Conversation(
                        chat,
                        Modifier.weight(1f).fillMaxWidth(),
                        show = { move ->
                            // Back to half height, to see the board at that move.
                            focus.clearFocus()
                            expanded = false
                            send(GameIntent.ShowMove(move))
                        }
                    )
                    Composer(chat, draft, { draft = it }, latestMove, send)
                }
            }
        }
    }
}

/** Half open, no lower than this, even when the board leaves less room below it. */
internal val MIN_HALF = 240.dp
internal val SHEET_CORNER = 28.dp

/** How far the top of the sheet must be dragged to expand, shrink or close it. */
private val DRAG_THRESHOLD = 48.dp

/** What a sheet's top says to TalkBack: its expand, shrink and close actions. */
internal data class SheetLabels(val expand: String, val shrink: String, val close: String)

/**
 * The drag handle and the title, with [subtitle] under it if there is one. Dragged up or down, it
 * expands, shrinks or closes the sheet; the title row is also a button that expands or shrinks it,
 * for TalkBack as well as taps.
 */
@Composable
internal fun SheetTop(
    title: String,
    expanded: Boolean,
    labels: SheetLabels,
    toggle: () -> Unit,
    dragged: (up: Boolean) -> Unit,
    close: () -> Unit,
    subtitle: String = ""
) {
    var dragDistance by remember { mutableFloatStateOf(0f) }
    val threshold = with(LocalDensity.current) { DRAG_THRESHOLD.toPx() }
    val toggleLabel = if (expanded) labels.shrink else labels.expand
    Column(
        Modifier.draggable(
            rememberDraggableState { dragDistance += it },
            Orientation.Vertical,
            onDragStopped = {
                if (dragDistance < -threshold) {
                    dragged(true)
                } else if (dragDistance > threshold) {
                    dragged(false)
                }
                dragDistance = 0f
            }
        )
    ) {
        Box(Modifier.fillMaxWidth().padding(top = 12.dp, bottom = 4.dp), contentAlignment = Alignment.Center) {
            Surface(
                Modifier.size(width = 32.dp, height = 4.dp),
                shape = MaterialTheme.shapes.extraSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = HANDLE_ALPHA)
            ) {}
        }
        Row(
            Modifier
                .fillMaxWidth()
                .heightIn(min = 48.dp)
                .clickable(onClickLabel = toggleLabel, onClick = toggle)
                .padding(start = 24.dp, end = 4.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(Modifier.weight(1f)) {
                Text(title, style = MaterialTheme.typography.titleMedium)
                if (subtitle.isNotEmpty()) {
                    Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            IconButton(onClick = close) {
                Icon(painterResource(R.drawable.ic_close), contentDescription = labels.close)
            }
        }
    }
}

private const val HANDLE_ALPHA = 0.4f

/** The messages, each move's under a chip that shows that move on the board; scrolled to the newest. */
@Composable
private fun Conversation(chat: GameChat, modifier: Modifier, show: (Int) -> Unit) {
    if (chat.moves.isEmpty()) {
        Box(modifier.padding(24.dp), contentAlignment = Alignment.Center) {
            Text(
                chat.empty,
                style = MaterialTheme.typography.bodyLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
        }
        return
    }
    val list = rememberLazyListState()
    val count = chat.moves.size + chat.moves.sumOf { it.messages.size }
    // Laid out from the bottom, newest first, so it opens on the newest message; as messages come,
    // back to it.
    LaunchedEffect(count) { list.animateScrollToItem(0) }
    LazyColumn(modifier, state = list, reverseLayout = true, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        chat.moves.withIndex().reversed().forEach { (index, move) ->
            items(move.messages.asReversed(), key = { it.id }) { Bubble(it) }
            item(key = "move-$index-${move.move}") { MoveHeading(move, show) }
        }
    }
}

@Composable
private fun MoveHeading(move: ChatMove, show: (Int) -> Unit) {
    Box(Modifier.fillMaxWidth().padding(top = 8.dp), contentAlignment = Alignment.Center) {
        FilterChip(selected = move.shown, onClick = { show(move.move) }, label = { Text(move.label) })
    }
}

@Composable
private fun Bubble(line: ChatLine) {
    val spoken = if (line.mine) stringResource(R.string.chat_you_said, line.text) else line.text
    val small = 6.dp
    val round = 18.dp
    Box(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp),
        contentAlignment = if (line.mine) Alignment.CenterEnd else Alignment.CenterStart
    ) {
        Surface(
            modifier = Modifier.widthIn(max = BUBBLE_WIDTH).semantics { contentDescription = spoken },
            // The corner by the edge it comes from is tucked in.
            shape = if (line.mine) {
                RoundedCornerShape(round, round, small, round)
            } else {
                RoundedCornerShape(round, round, round, small)
            },
            color = if (line.mine) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHighest
        ) {
            Text(line.text, style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp))
        }
    }
}

private val BUBBLE_WIDTH: Dp = 300.dp

/** What a new message is about, when it isn't the latest move, and the field with its Send button. */
@Composable
private fun Composer(chat: GameChat, draft: String, edit: (String) -> Unit, latestMove: Int?, send: (GameIntent) -> Unit) {
    val submit = {
        if (chat.canSend && draft.isNotBlank()) {
            send(GameIntent.SendChat(draft))
            edit("")
        }
    }
    Column(Modifier.padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (chat.about.isNotEmpty() && latestMove != null) {
            val back = stringResource(R.string.back_to_latest_move)
            InputChip(
                selected = true,
                onClick = { send(GameIntent.ShowMove(latestMove)) },
                label = { Text(chat.about) },
                trailingIcon = {
                    Icon(painterResource(R.drawable.ic_close), contentDescription = null, Modifier.size(InputChipDefaults.IconSize))
                },
                modifier = Modifier.semantics {
                    onClick(label = back) {
                        send(GameIntent.ShowMove(latestMove))
                        true
                    }
                }
            )
        }
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            TextField(
                value = draft,
                onValueChange = edit,
                enabled = chat.canSend,
                placeholder = { Text(chat.placeholder) },
                maxLines = 4,
                shape = RoundedCornerShape(FIELD_CORNER),
                colors = TextFieldDefaults.colors(
                    focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                    unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                    disabledContainerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                    focusedIndicatorColor = Color.Transparent,
                    unfocusedIndicatorColor = Color.Transparent,
                    disabledIndicatorColor = Color.Transparent
                ),
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences, imeAction = ImeAction.Send),
                keyboardActions = KeyboardActions(onSend = { submit() }),
                modifier = Modifier.weight(1f)
            )
            FilledIconButton(
                onClick = submit,
                enabled = chat.canSend && draft.isNotBlank(),
                modifier = Modifier.padding(bottom = 4.dp).width(48.dp).height(48.dp)
            ) {
                Icon(painterResource(R.drawable.ic_send), contentDescription = stringResource(R.string.send_message))
            }
        }
    }
}

private val FIELD_CORNER = 28.dp
