package kimyou.game

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.waitForUpOrCancellation
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.PressInteraction
import androidx.compose.foundation.interaction.collectIsDraggedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalFloatingToolbar
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.IconButtonDefaults
import androidx.compose.material3.IconToggleButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.InputChipDefaults
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SheetValue
import androidx.compose.material3.Slider
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.ToggleButtonDefaults
import androidx.compose.material3.ToggleButtonShapes
import androidx.compose.material3.rememberBottomSheetState
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.onSizeChanged
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.disabled
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntRect
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Popup
import androidx.compose.ui.window.PopupPositionProvider
import androidx.compose.ui.window.PopupProperties
import kimyou.R
import kimyou.core.BoardPlace
import kimyou.core.GameIntent
import kimyou.core.LineChoice
import kimyou.core.LineSwitcher
import kimyou.core.MarkKind
import kimyou.core.MarkingView
import kimyou.core.MoveNavigation
import kimyou.core.NoteView
import kimyou.core.RatingChoice
import kimyou.core.ReviewIntent
import kimyou.core.ReviewView
import kimyou.core.StoneColor
import kimyou.core.VariationChip
import kimyou.design.Stone
import kimyou.design.Unfold
import kotlin.math.roundToInt
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Under a finished game's board, top to bottom: the context row (the line switcher at a branch, or
 * the variation chip, or the hint; undo; [trailing] at its end; gone when it has none of them),
 * the note slot, and the slider with its marker dots. [ReviewToolbar] floats below them.
 */
@Composable
internal fun ReviewControls(
    review: ReviewView,
    navigation: MoveNavigation,
    send: (GameIntent) -> Unit,
    hasTrailing: Boolean = false,
    trailing: @Composable RowScope.() -> Unit = {}
) {
    var editing by rememberSaveable { mutableStateOf(false) }
    Column(Modifier.fillMaxWidth()) {
        val context = review.lines != null || review.variation != null || review.hint.isNotEmpty() || review.canUndo || hasTrailing
        Unfold(context) { shown -> if (shown) ContextRow(review, send, trailing) }
        NoteSlot(review.note, onEdit = { editing = true })
        MarkerSlider(review, navigation, send)
    }
    if (editing) {
        NoteSheet(review.note, review.ratings, send, onClose = { editing = false })
    }
}

@Composable
private fun ContextRow(review: ReviewView, send: (GameIntent) -> Unit, trailing: @Composable RowScope.() -> Unit) {
    Row(
        Modifier
            .fillMaxWidth()
            .heightIn(min = 48.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Box(Modifier.weight(1f)) {
            val lines = review.lines
            val variation = review.variation
            when {
                lines != null -> LineSwitcherRow(lines, send)

                variation != null -> VariationChipButton(variation, send)

                review.hint.isNotEmpty() -> Text(
                    review.hint,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp)
                )
            }
        }
        if (review.canUndo) {
            IconButton(onClick = { send(ReviewIntent.Undo) }) {
                Icon(painterResource(R.drawable.ic_undo), contentDescription = stringResource(R.string.undo))
            }
        }
        trailing()
    }
}

/** The lines from a branch as connected buttons, each with its letter on a stone as on the board. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun LineSwitcherRow(switcher: LineSwitcher, send: (GameIntent) -> Unit) {
    val groupLabel = stringResource(R.string.lines_from, switcher.from)
    Row(
        Modifier
            .horizontalScroll(rememberScrollState())
            .semantics { contentDescription = groupLabel },
        horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween)
    ) {
        val last = switcher.lines.lastIndex
        switcher.lines.forEachIndexed { index, line ->
            val spoken = stringResource(R.string.line_choice, line.letter, line.label)
            ToggleButton(
                checked = line.selected,
                onCheckedChange = { send(ReviewIntent.SwitchLine(index)) },
                shapes = when {
                    // After the game's last move, a single tried line.
                    last == 0 -> ToggleButtonShapes(
                        ToggleButtonDefaults.shape,
                        ToggleButtonDefaults.pressedShape,
                        ToggleButtonDefaults.checkedShape
                    )

                    index == 0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()

                    index == last -> ButtonGroupDefaults.connectedTrailingButtonShapes()

                    else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                },
                modifier = Modifier
                    .heightIn(min = SWITCHER_HEIGHT)
                    .semantics {
                        role = Role.RadioButton
                        contentDescription = spoken
                    }
            ) {
                LetterStone(line)
                Spacer(Modifier.width(6.dp))
                Text(line.label, maxLines = 1)
            }
        }
    }
}

private val SWITCHER_HEIGHT = 44.dp

/** A line's letter on a small stone of the color that plays it. */
@Composable
private fun LetterStone(line: LineChoice) {
    val black = line.color == StoneColor.BLACK
    Box(contentAlignment = Alignment.Center) {
        Stone(black = black, size = 20.dp)
        Text(
            line.letter,
            fontSize = 11.sp,
            fontWeight = FontWeight.Bold,
            color = if (black) STONE_INK_ON_BLACK else STONE_INK_ON_WHITE
        )
    }
}

private val STONE_INK_ON_BLACK = Color(0xFFF2EDE6)
private val STONE_INK_ON_WHITE = Color(0xFF1A1510)

/** In a variation: where it left the game; tapped, back to the game at that move. */
@Composable
private fun VariationChipButton(chip: VariationChip, send: (GameIntent) -> Unit) {
    InputChip(
        selected = true,
        onClick = { send(ReviewIntent.LeaveVariation) },
        label = { Text(chip.text, maxLines = 1) },
        leadingIcon = {
            Icon(painterResource(R.drawable.ic_alt_route), contentDescription = null, Modifier.size(InputChipDefaults.IconSize))
        },
        trailingIcon = { Icon(painterResource(R.drawable.ic_close), contentDescription = null, Modifier.size(InputChipDefaults.IconSize)) },
        modifier = Modifier.semantics { contentDescription = chip.spoken }
    )
}

/**
 * The shown move's note and rating: a dashed "Add a note or rating" while it has neither, else a
 * card with the rating and the note's first two lines. Either opens the note sheet.
 */
@Composable
private fun NoteSlot(note: NoteView, onEdit: () -> Unit) {
    val shape = MaterialTheme.shapes.large
    val rating = note.rating
    if (note.text.isEmpty() && rating == null) {
        val outline = MaterialTheme.colorScheme.outline
        val radius = with(LocalDensity.current) { LARGE_CORNER.toPx() }
        Row(
            Modifier
                .fillMaxWidth()
                .padding(vertical = 4.dp)
                .clip(shape)
                .drawBehind {
                    drawRoundRect(
                        outline,
                        cornerRadius = CornerRadius(radius),
                        style = Stroke(width = 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6.dp.toPx(), 4.dp.toPx())))
                    )
                }
                .clickable(onClick = onEdit)
                .padding(horizontal = 16.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(painterResource(R.drawable.ic_sticky_note), contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
            Spacer(Modifier.width(12.dp))
            Text(note.add, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        return
    }
    val edit = stringResource(R.string.edit_note)
    Surface(
        onClick = onEdit,
        shape = shape,
        color = MaterialTheme.colorScheme.surfaceContainer,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp)
            .semantics { onClick(label = edit) { onEdit().let { true } } }
    ) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.Top) {
            if (rating != null) {
                Text(
                    rating.glyph,
                    style = MaterialTheme.typography.titleMedium,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.Bold
                )
            } else {
                Icon(painterResource(R.drawable.ic_notes), contentDescription = null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Spacer(Modifier.width(12.dp))
            Text(
                buildAnnotatedString {
                    if (rating != null) {
                        withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(rating.label) }
                        if (note.text.isNotEmpty()) append(" · ")
                    }
                    append(note.text)
                },
                style = MaterialTheme.typography.bodyMedium,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis
            )
        }
    }
}

private val LARGE_CORNER = 16.dp

/**
 * The slider through the game, with a dot above it at each move that has something on it (tapped,
 * it goes there and says what's there) and the chat as dots on the track. While dragged, a bubble
 * says the move, and what's on it.
 */
@Composable
private fun MarkerSlider(review: ReviewView, navigation: MoveNavigation, send: (GameIntent) -> Unit) {
    if (navigation.latest <= 0) return
    var tip by remember { mutableStateOf<String?>(null) }
    var tipAt by remember { mutableStateOf(0f) }
    LaunchedEffect(tip) {
        if (tip != null) {
            delay(TIP_MS)
            tip = null
        }
    }
    val latest = navigation.latest.toFloat()
    BoxWithConstraints(Modifier.fillMaxWidth().padding(top = 4.dp)) {
        val width = maxWidth

        // The handle's centre runs from half its width in from either end.
        fun xOf(move: Int): Dp = HANDLE / 2 + (width - HANDLE) * (move / latest)
        Column {
            Box(Modifier.fillMaxWidth().height(LANE)) {
                review.markers.forEach { marker ->
                    Box(
                        Modifier
                            // Taller than the lane, centred on it: a comfortable target for a small dot.
                            .offset(x = xOf(marker.move) - DOT_TARGET / 2, y = (LANE - DOT_TARGET) / 2)
                            .size(DOT_TARGET)
                            .clickable(onClickLabel = marker.tooltip) {
                                send(GameIntent.ShowMove(marker.move))
                                tip = marker.tooltip
                                tipAt = marker.move / latest
                            }
                            .semantics { contentDescription = marker.tooltip },
                        contentAlignment = Alignment.Center
                    ) {
                        Box(
                            Modifier
                                .size(if (marker.shown) 10.dp else 8.dp)
                                .background(
                                    if (marker.shown) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.tertiary,
                                    CircleShape
                                )
                        )
                    }
                }
            }
            val interaction = remember { MutableInteractionSource() }
            val dragged by interaction.collectIsDraggedAsState()
            val pressed by interaction.collectIsPressedAsState()
            val label = stringResource(R.string.move_slider)
            Box {
                Slider(
                    value = navigation.shown.toFloat(),
                    onValueChange = { value ->
                        val move = value.roundToInt()
                        if (move != navigation.shown) send(GameIntent.ShowMove(move))
                    },
                    valueRange = 0f..latest,
                    interactionSource = interaction,
                    modifier = Modifier
                        .fillMaxWidth()
                        .semantics { contentDescription = label }
                )
                ChatDots(review.chatMoves, navigation, Modifier.matchParentSize())
                if (dragged || pressed) {
                    val summary = review.markers.firstOrNull { it.move == navigation.shown }?.summary
                    val text = if (summary ==
                        null
                    ) {
                        navigation.shown.toString()
                    } else {
                        stringResource(R.string.slider_bubble, navigation.shown, summary)
                    }
                    Bubble(text, navigation.shown / latest, width, Modifier.offset(y = -BUBBLE_RISE))
                }
            }
        }
        tip?.let { Bubble(it, tipAt, width, Modifier.offset(y = -BUBBLE_RISE)) }
    }
}

/** A small dark label over the slider at [fraction] across, kept within [width]. */
@Composable
private fun Bubble(text: String, fraction: Float, width: Dp, modifier: Modifier) {
    val density = LocalDensity.current
    var bubbleWidth by remember { mutableStateOf(0) }
    val centre = with(density) { (HANDLE / 2 + (width - HANDLE) * fraction).toPx() }
    val left = (centre - bubbleWidth / 2f).coerceIn(0f, (with(density) { width.toPx() } - bubbleWidth).coerceAtLeast(0f))
    Surface(
        color = MaterialTheme.colorScheme.inverseSurface,
        contentColor = MaterialTheme.colorScheme.inverseOnSurface,
        shape = MaterialTheme.shapes.small,
        modifier = modifier
            .offset { IntOffset(left.roundToInt(), 0) }
            .widthIn(max = width)
            .semantics { liveRegion = LiveRegionMode.Polite }
    ) {
        Text(
            text,
            style = MaterialTheme.typography.labelMedium,
            modifier = Modifier
                .onSizeChanged { bubbleWidth = it.width }
                .padding(horizontal = 8.dp, vertical = 4.dp)
        )
    }
}

/** The players' chat, as small dots on the slider's track at the moves it was said at. */
@Composable
private fun ChatDots(moves: List<Int>, navigation: MoveNavigation, modifier: Modifier) {
    if (moves.isEmpty()) return
    val past = MaterialTheme.colorScheme.onPrimary
    val ahead = MaterialTheme.colorScheme.onSurfaceVariant
    Canvas(modifier) {
        val handle = HANDLE.toPx()
        val radius = 2.dp.toPx()
        for (move in moves) {
            val x = handle / 2 + (size.width - handle) * (move / navigation.latest.toFloat())
            drawCircle(if (move <= navigation.shown) past else ahead, radius, Offset(x, size.height / 2))
        }
    }
}

/** Material 3's slider handle is this wide; its centre stops half of it in from each end. */
private val HANDLE = 4.dp
private val LANE = 16.dp
private val DOT_TARGET = 32.dp
private val BUBBLE_RISE = 36.dp
private const val TIP_MS = 2600L

/** « ‹ Move N of M › »: ‹ › one move along the line, « » ten. Held, each repeats. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun ReviewToolbar(review: ReviewView, send: (GameIntent) -> Unit) {
    HorizontalFloatingToolbar(expanded = true) {
        RepeatingIconButton(R.drawable.ic_fast_rewind, stringResource(R.string.back_ten_moves), review.canGoBack, FAST_REPEAT_MS) {
            send(ReviewIntent.Step(-FAST_STEP))
        }
        RepeatingIconButton(R.drawable.ic_chevron_left, stringResource(R.string.previous_move), review.canGoBack, REPEAT_MS) {
            send(ReviewIntent.Step(-1))
        }
        Column(
            Modifier
                .widthIn(min = 96.dp)
                .padding(horizontal = 4.dp)
                .semantics(mergeDescendants = true) {
                    contentDescription = review.spoken
                    liveRegion = LiveRegionMode.Polite
                },
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(review.label, style = MaterialTheme.typography.titleSmall.copy(fontFeatureSettings = "tnum"), maxLines = 1)
            Text(
                review.sublabel,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1
            )
        }
        RepeatingIconButton(R.drawable.ic_chevron_right, stringResource(R.string.next_move), review.canGoForward, REPEAT_MS) {
            send(ReviewIntent.Step(1))
        }
        RepeatingIconButton(R.drawable.ic_fast_forward, stringResource(R.string.forward_ten_moves), review.canGoForward, FAST_REPEAT_MS) {
            send(ReviewIntent.Step(FAST_STEP))
        }
    }
}

private const val FAST_STEP = 10
private const val HOLD_MS = 420L
private const val REPEAT_MS = 80L
private const val FAST_REPEAT_MS = 220L

/** An icon button that acts once when pressed and, held, again every [repeatMs] until let go. */
@Composable
private fun RepeatingIconButton(icon: Int, label: String, enabled: Boolean, repeatMs: Long, onStep: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val step by rememberUpdatedState(onStep)
    val stillEnabled by rememberUpdatedState(enabled)
    val tint = LocalContentColor.current.let { if (enabled) it else it.copy(alpha = DISABLED_ALPHA) }
    // A 48dp target around the 40dp button, as Material's own icon buttons have.
    Box(
        Modifier
            .size(TARGET)
            .semantics {
                role = Role.Button
                contentDescription = label
                if (!enabled) disabled()
                onClick {
                    step()
                    true
                }
            }
            // Keyed on nothing: reaching the end of the line mid-hold disables the button, and
            // restarting the gesture then would leave its press showing.
            .pointerInput(Unit) {
                coroutineScope {
                    awaitEachGesture {
                        val down = awaitFirstDown()
                        if (!stillEnabled) return@awaitEachGesture
                        val press = PressInteraction.Press(down.position)
                        interaction.tryEmit(press)
                        var ended: PressInteraction = PressInteraction.Cancel(press)
                        val repeating = launch {
                            delay(HOLD_MS)
                            while (isActive && stillEnabled) {
                                step()
                                delay(repeatMs)
                            }
                        }
                        try {
                            step()
                            if (waitForUpOrCancellation() != null) ended = PressInteraction.Release(press)
                        } finally {
                            repeating.cancel()
                            interaction.tryEmit(ended)
                        }
                    }
                }
            },
        contentAlignment = Alignment.Center
    ) {
        Box(
            Modifier
                .size(IconButtonDefaults.smallContainerSize())
                .clip(CircleShape)
                .indication(interaction, ripple()),
            contentAlignment = Alignment.Center
        ) {
            Icon(painterResource(icon), contentDescription = null, tint = tint)
        }
    }
}

private val TARGET = 48.dp

private const val DISABLED_ALPHA = 0.38f

/**
 * The note sheet: four one-tap ratings (tap again to clear) above the note, then Delete (when
 * there's something to delete), Cancel and Save. A rating alone is fine.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NoteSheet(note: NoteView, ratings: List<RatingChoice>, send: (GameIntent) -> Unit, onClose: () -> Unit) {
    var text by rememberSaveable { mutableStateOf(note.text) }
    var rating by rememberSaveable { mutableStateOf(note.rating?.rating) }
    val sheet = rememberBottomSheetState(SheetValue.Hidden, setOf(SheetValue.Hidden, SheetValue.Expanded))
    val scope = rememberCoroutineScope()
    val close = { scope.launch { sheet.hide() }.invokeOnCompletion { onClose() } }
    val focus = remember { FocusRequester() }
    ModalBottomSheet(onDismissRequest = onClose, sheetState = sheet) {
        Column(
            Modifier
                .padding(horizontal = 24.dp)
                .padding(bottom = 16.dp)
                .imePadding(),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            Text(note.title, style = MaterialTheme.typography.titleMedium)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                ratings.forEach { choice ->
                    FilterChip(
                        selected = rating == choice.rating,
                        onClick = { rating = if (rating == choice.rating) null else choice.rating },
                        label = {
                            Text(
                                buildAnnotatedString {
                                    withStyle(SpanStyle(fontWeight = FontWeight.Bold)) { append(choice.glyph) }
                                    append(" ")
                                    append(choice.label)
                                }
                            )
                        }
                    )
                }
            }
            OutlinedTextField(
                value = text,
                onValueChange = { text = it },
                placeholder = { Text(note.placeholder) },
                minLines = 3,
                maxLines = 8,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                modifier = Modifier.fillMaxWidth().focusRequester(focus)
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (note.text.isNotEmpty() || note.rating != null) {
                    TextButton(onClick = {
                        send(ReviewIntent.SaveNote("", null))
                        close()
                    }) { Text(stringResource(R.string.note_delete)) }
                }
                Spacer(Modifier.weight(1f))
                TextButton(onClick = { close() }) { Text(stringResource(R.string.note_cancel)) }
                Spacer(Modifier.width(8.dp))
                Button(onClick = {
                    send(ReviewIntent.SaveNote(text, rating))
                    close()
                }) { Text(stringResource(R.string.note_save)) }
            }
        }
    }
    LaunchedEffect(Unit) { focus.requestFocus() }
}

/**
 * The marks a held point can take, in a small bar over the point: △ □ ○ ✕ A 1, and a bin when the
 * point already has one. [place] is where the point is in the board, as fractions of its size.
 */
@Composable
internal fun MarksPopup(marking: MarkingView, place: BoardPlace, send: (GameIntent) -> Unit) {
    val haptics = LocalHapticFeedback.current
    LaunchedEffect(marking.point) { haptics.performHapticFeedback(HapticFeedbackType.LongPress) }
    val gap = with(LocalDensity.current) { POPUP_GAP.roundToPx() }
    val label = stringResource(R.string.marks_label)
    Popup(
        popupPositionProvider = remember(place, gap) { OverPoint(place, gap) },
        onDismissRequest = { send(ReviewIntent.CloseMarks) },
        properties = PopupProperties(focusable = true)
    ) {
        AnimatedVisibility(true, enter = fadeIn(), exit = fadeOut()) {
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                shadowElevation = 6.dp,
                modifier = Modifier.semantics { contentDescription = label }
            ) {
                Row(Modifier.padding(4.dp)) {
                    marking.options.forEach { option ->
                        IconToggleButton(
                            checked = option.on,
                            onCheckedChange = { send(ReviewIntent.Mark(marking.point, option.kind)) },
                            colors = IconButtonDefaults.iconToggleButtonColors(
                                checkedContainerColor = MaterialTheme.colorScheme.secondaryContainer,
                                checkedContentColor = MaterialTheme.colorScheme.onSecondaryContainer
                            ),
                            modifier = Modifier.semantics { contentDescription = option.label }
                        ) { MarkGlyph(option.kind) }
                    }
                    if (marking.canRemove) {
                        IconButton(onClick = { send(ReviewIntent.Mark(marking.point, null)) }) {
                            Icon(painterResource(R.drawable.ic_delete), contentDescription = stringResource(R.string.remove_mark))
                        }
                    }
                }
            }
        }
    }
}

private val POPUP_GAP = 28.dp

@Composable
private fun MarkGlyph(kind: MarkKind) {
    when (kind) {
        MarkKind.TRIANGLE -> Icon(painterResource(R.drawable.ic_mark_triangle), contentDescription = null)
        MarkKind.SQUARE -> Icon(painterResource(R.drawable.ic_mark_square), contentDescription = null)
        MarkKind.CIRCLE -> Icon(painterResource(R.drawable.ic_mark_circle), contentDescription = null)
        MarkKind.CROSS -> Icon(painterResource(R.drawable.ic_close), contentDescription = null)
        MarkKind.LETTER -> Text("A", style = MaterialTheme.typography.titleMedium)
        MarkKind.NUMBER -> Text("1", style = MaterialTheme.typography.titleMedium)
    }
}

/** Puts the popup just above the point (below it near the top), centred on it and kept on screen. */
private class OverPoint(private val place: BoardPlace, private val gap: Int) : PopupPositionProvider {
    override fun calculatePosition(
        anchorBounds: IntRect,
        windowSize: IntSize,
        layoutDirection: LayoutDirection,
        popupContentSize: IntSize
    ): IntOffset {
        val x = anchorBounds.left + place.x * anchorBounds.width
        val y = anchorBounds.top + place.y * anchorBounds.height
        val left = (x - popupContentSize.width / 2f).roundToInt().coerceIn(0, (windowSize.width - popupContentSize.width).coerceAtLeast(0))
        val above = (y - gap - popupContentSize.height).roundToInt()
        val top = if (above >= 0) above else (y + gap).roundToInt()
        return IntOffset(left, top)
    }
}
