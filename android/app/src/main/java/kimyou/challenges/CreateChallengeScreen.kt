package kimyou.challenges

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.rotate
import androidx.compose.ui.layout.layout
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.unit.dp
import kimyou.R
import kimyou.core.ChoiceStyle
import kimyou.core.CreateChallengeIntent
import kimyou.core.CreateChallengeView
import kimyou.core.FormField
import kimyou.design.ConnectedChoice
import kimyou.design.UNFOLD_MS
import kimyou.design.Unfold

/** What the Create challenge screen can ask for. */
interface CreateChallengeActions {
    fun send(intent: CreateChallengeIntent)

    /** The challenge is posted. */
    fun posted()

    fun close()
}

/**
 * The challenge form. The core decides its fields, their options and which are locked; this draws
 * them in order, with the less used ones folded under More options, and Post at the bottom.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun CreateChallengeScreen(view: CreateChallengeView?, actions: CreateChallengeActions) {
    val posted = view?.posted == true
    LaunchedEffect(posted) {
        if (posted) actions.posted()
    }
    Scaffold(
        // Above the keyboard while typing the name, Post included.
        modifier = Modifier.imePadding(),
        topBar = {
            TopAppBar(
                title = { Text(stringResource(R.string.create_challenge)) },
                navigationIcon = {
                    IconButton(onClick = actions::close) {
                        Icon(painterResource(R.drawable.ic_close), contentDescription = stringResource(R.string.close))
                    }
                }
            )
        },
        bottomBar = { if (view != null) PostBar(view, actions) }
    ) { padding ->
        Box(
            Modifier
                .fillMaxSize()
                .padding(padding),
            contentAlignment = Alignment.TopCenter
        ) {
            if (view == null) {
                LoadingIndicator(
                    Modifier
                        .align(Alignment.Center)
                        .size(64.dp)
                )
            } else {
                Form(view, actions)
            }
        }
    }
}

@Composable
private fun Form(view: CreateChallengeView, actions: CreateChallengeActions) {
    var showMore by rememberSaveable { mutableStateOf(false) }
    // The chevron turns as the fields below unfold, over the same time.
    val chevron by animateFloatAsState(
        if (showMore) 180f else 0f,
        tween(UNFOLD_MS, easing = FastOutSlowInEasing),
        label = "chevron"
    )
    Column(
        Modifier
            .widthIn(max = 640.dp)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 8.dp)
    ) {
        view.fields.forEach { Field(it, actions) }
        HorizontalDivider(Modifier.padding(top = 8.dp))
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(role = Role.Button, onClickLabel = stringResource(R.string.more_challenge_options)) { showMore = !showMore }
                .semantics { stateDescription = if (showMore) "Expanded" else "Collapsed" }
                .padding(horizontal = 4.dp, vertical = 16.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Text(
                stringResource(R.string.more_challenge_options),
                style = MaterialTheme.typography.bodyLarge,
                modifier = Modifier.weight(1f)
            )
            Icon(
                painterResource(R.drawable.ic_expand_more),
                contentDescription = null,
                modifier = Modifier
                    .toEdge()
                    .rotate(chevron)
            )
        }
        // The summary folds away as the fields unfold, and back.
        Unfold(showMore) { open ->
            Column {
                if (open) {
                    view.more.forEach { Field(it, actions) }
                } else {
                    Text(
                        view.moreSummary,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(start = 4.dp, end = 4.dp)
                    )
                }
            }
        }
        Spacer(Modifier.height(24.dp))
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun PostBar(view: CreateChallengeView, actions: CreateChallengeActions) {
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLow) {
        Column(
            Modifier
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            if (view.message.isNotEmpty()) {
                Text(
                    view.message,
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.error,
                    modifier = Modifier
                        .widthIn(max = 640.dp)
                        .fillMaxWidth()
                        .padding(bottom = 8.dp)
                )
            }
            Button(
                onClick = { actions.send(CreateChallengeIntent.Post) },
                enabled = !view.posting,
                shapes = ButtonDefaults.shapes(),
                modifier = Modifier
                    .widthIn(max = 640.dp)
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
            ) {
                if (view.posting) {
                    LoadingIndicator(Modifier.size(24.dp))
                } else {
                    Text(view.postLabel)
                }
            }
        }
    }
}

@Composable
private fun Field(field: FormField, actions: CreateChallengeActions) {
    when (field) {
        is FormField.Choice -> when (field.style) {
            ChoiceStyle.SEGMENTED -> Labelled(field.label, field.note) {
                ConnectedChoice(
                    options = field.options,
                    selected = field.options.firstOrNull { it.value == field.selected },
                    label = { it?.label.orEmpty() },
                    onSelect = { option -> option?.let { actions.send(CreateChallengeIntent.Choose(field.id, it.value)) } }
                )
            }

            ChoiceStyle.CHIPS -> Labelled(field.label, field.note) { Chips(field, actions) }

            ChoiceStyle.MENU -> Menu(field, actions)
        }

        is FormField.Switch -> Row(
            Modifier
                .fillMaxWidth()
                .padding(horizontal = 4.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            LabelAndNote(field.label, field.note, Modifier.weight(1f))
            Switch(checked = field.on, onCheckedChange = { actions.send(CreateChallengeIntent.Switch(field.id, it)) })
        }

        is FormField.Text -> TextEntry(field, actions)
    }
}

/** A field whose control sits under its label, with the note under the control. */
@Composable
private fun Labelled(label: String, note: String, control: @Composable () -> Unit) {
    Column(Modifier.padding(vertical = 10.dp)) {
        Text(
            label,
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(start = 4.dp, bottom = 8.dp)
        )
        control()
        if (note.isNotEmpty()) {
            Text(
                note,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(start = 4.dp, top = 6.dp)
            )
        }
    }
}

@Composable
private fun LabelAndNote(label: String, note: String, modifier: Modifier = Modifier) {
    Column(modifier) {
        Text(label, style = MaterialTheme.typography.bodyLarge)
        if (note.isNotEmpty()) {
            Text(note, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@Composable
private fun Chips(field: FormField.Choice, actions: CreateChallengeActions) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        field.options.forEach { option ->
            val selected = option.value == field.selected
            FilterChip(
                selected = selected,
                onClick = { actions.send(CreateChallengeIntent.Choose(field.id, option.value)) },
                label = { Text(option.label) },
                leadingIcon = if (selected) {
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

/** A row that shows the chosen value and opens a menu of the others. A locked field shows its value only. */
@Composable
private fun Menu(field: FormField.Choice, actions: CreateChallengeActions) {
    var open by remember { mutableStateOf(false) }
    val value = field.options.firstOrNull { it.value == field.selected }?.label.orEmpty()
    Box(Modifier.fillMaxWidth()) {
        Row(
            Modifier
                .fillMaxWidth()
                .clickable(enabled = field.enabled, role = Role.DropdownList) { open = true }
                .padding(horizontal = 4.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            LabelAndNote(field.label, field.note, Modifier.weight(1f))
            Text(
                value,
                style = MaterialTheme.typography.bodyLarge,
                color = if (field.enabled) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outline
            )
            if (field.enabled) {
                Icon(
                    painterResource(R.drawable.ic_expand_more),
                    contentDescription = null,
                    tint = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.toEdge()
                )
            }
        }
        // The menu opens under the value it changes, at the right, not at the row's start.
        Box(Modifier.align(Alignment.BottomEnd)) {
            DropdownMenu(expanded = open, onDismissRequest = { open = false }, modifier = Modifier.heightIn(max = 360.dp)) {
                field.options.forEach { option ->
                    DropdownMenuItem(
                        text = { Text(option.label) },
                        onClick = {
                            open = false
                            actions.send(CreateChallengeIntent.Choose(field.id, option.value))
                        },
                        trailingIcon = if (option.value == field.selected) {
                            { Icon(painterResource(R.drawable.ic_check), contentDescription = null) }
                        } else {
                            null
                        }
                    )
                }
            }
        }
    }
}

/** Typed text is kept here as it's typed, and sent to the core, which keeps it for posting. */
@Composable
private fun TextEntry(field: FormField.Text, actions: CreateChallengeActions) {
    var text by rememberSaveable(field.id) { mutableStateOf(field.text) }
    OutlinedTextField(
        value = text,
        onValueChange = {
            text = it
            actions.send(CreateChallengeIntent.Type(field.id, it))
        },
        label = { Text(field.label) },
        placeholder = { Text(field.placeholder) },
        singleLine = true,
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 8.dp)
    )
}

/**
 * The chevron is drawn 6 dp inside its 24 dp box on each side. Taking that much less room at the
 * end lets its tip meet the row's edge, in line with the switches and plain values on other rows.
 */
private fun Modifier.toEdge(): Modifier = layout { measurable, constraints ->
    val placeable = measurable.measure(constraints)
    layout(placeable.width - CHEVRON_INSET.roundToPx(), placeable.height) { placeable.place(0, 0) }
}

private val CHEVRON_INSET = 6.dp
