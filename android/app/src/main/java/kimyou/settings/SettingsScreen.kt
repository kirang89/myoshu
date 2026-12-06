package kimyou.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ButtonGroupDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MediumFlexibleTopAppBar
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedListItem
import androidx.compose.material3.Text
import androidx.compose.material3.ToggleButton
import androidx.compose.material3.ToggleButtonDefaults
import androidx.compose.material3.TopAppBarDefaults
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
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kimyou.R
import kimyou.core.BoardStyle
import kimyou.design.ConfirmDialog
import kimyou.design.ThemeChoice

/** What the settings screen shows. */
data class SettingsState(val theme: ThemeChoice, val boardStyle: BoardStyle, val userName: String?, val version: String)

/** What the settings screen can ask for. */
interface SettingsActions {
    fun setTheme(choice: ThemeChoice)

    fun setBoardStyle(style: BoardStyle)

    fun openNotificationSettings()

    fun signOut()

    fun back()
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SettingsScreen(state: SettingsState, actions: SettingsActions) {
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    var confirmingSignOut by remember { mutableStateOf(false) }

    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            MediumFlexibleTopAppBar(
                title = { Text(stringResource(R.string.settings_title)) },
                navigationIcon = {
                    IconButton(onClick = actions::back) {
                        Icon(painterResource(R.drawable.ic_arrow_back), contentDescription = stringResource(R.string.back))
                    }
                },
                scrollBehavior = scroll
            )
        }
    ) { padding ->
        Box(
            Modifier
                .fillMaxSize()
                .padding(padding),
            contentAlignment = Alignment.TopCenter
        ) {
            Column(
                Modifier
                    .widthIn(max = 640.dp)
                    .verticalScroll(rememberScrollState())
                    .padding(horizontal = 16.dp, vertical = 8.dp)
            ) {
                Section(R.string.settings_appearance)
                Label(R.string.settings_theme)
                Choice(
                    options = ThemeChoice.entries,
                    selected = state.theme,
                    label = { stringResource(it.label) },
                    onSelect = actions::setTheme
                )
                Spacer(Modifier.height(16.dp))
                Label(R.string.settings_board)
                Choice(
                    options = BoardStyle.entries,
                    selected = state.boardStyle,
                    label = { stringResource(it.label) },
                    onSelect = actions::setBoardStyle
                )
                if (state.boardStyle == BoardStyle.REALISTIC) {
                    Text(
                        stringResource(R.string.board_realistic_note),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(top = 8.dp, start = 4.dp)
                    )
                }

                Section(R.string.settings_notifications)
                SegmentedListItem(
                    onClick = actions::openNotificationSettings,
                    shapes = ListItemDefaults.segmentedShapes(index = 0, count = 1),
                    supportingContent = { Text(stringResource(R.string.settings_notifications_text)) },
                    trailingContent = { Icon(painterResource(R.drawable.ic_open_in_new), contentDescription = null) }
                ) { Text(stringResource(R.string.settings_notifications)) }

                if (state.userName != null) {
                    Section(R.string.settings_account)
                    Text(
                        stringResource(R.string.signed_in_as, state.userName),
                        style = MaterialTheme.typography.bodyLarge,
                        modifier = Modifier.padding(start = 4.dp)
                    )
                    Spacer(Modifier.height(12.dp))
                    OutlinedButton(onClick = { confirmingSignOut = true }, shapes = ButtonDefaults.shapes()) {
                        Text(stringResource(R.string.sign_out))
                    }
                }

                Section(R.string.settings_about)
                Text(
                    stringResource(R.string.version, state.version),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(start = 4.dp, bottom = 24.dp)
                )
            }
        }
    }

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

private val ThemeChoice.label: Int
    get() = when (this) {
        ThemeChoice.SYSTEM -> R.string.theme_system
        ThemeChoice.LIGHT -> R.string.theme_light
        ThemeChoice.DARK -> R.string.theme_dark
    }

private val BoardStyle.label: Int
    get() = when (this) {
        BoardStyle.CLASSIC -> R.string.board_classic
        BoardStyle.REALISTIC -> R.string.board_realistic
    }

@Composable
private fun Section(title: Int) {
    Text(
        stringResource(title),
        style = MaterialTheme.typography.titleSmall,
        color = MaterialTheme.colorScheme.primary,
        modifier = Modifier
            .padding(top = 28.dp, bottom = 12.dp, start = 4.dp)
            .semantics { heading() }
    )
}

@Composable
private fun Label(text: Int) {
    Text(stringResource(text), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(start = 4.dp, bottom = 8.dp))
}

/** One of a few options: Expressive's connected button group, which replaces segmented buttons. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun <T> Choice(options: List<T>, selected: T, label: @Composable (T) -> String, onSelect: (T) -> Unit) {
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(ButtonGroupDefaults.ConnectedSpaceBetween)) {
        options.forEachIndexed { index, option ->
            val checked = option == selected
            ToggleButton(
                checked = checked,
                onCheckedChange = { onSelect(option) },
                shapes = when (index) {
                    0 -> ButtonGroupDefaults.connectedLeadingButtonShapes()
                    options.lastIndex -> ButtonGroupDefaults.connectedTrailingButtonShapes()
                    else -> ButtonGroupDefaults.connectedMiddleButtonShapes()
                },
                modifier = Modifier
                    .weight(1f)
                    .semantics { role = Role.RadioButton }
            ) {
                if (checked) {
                    Icon(
                        painterResource(R.drawable.ic_check),
                        contentDescription = null,
                        modifier = Modifier.size(ToggleButtonDefaults.IconSize)
                    )
                    Spacer(Modifier.size(ToggleButtonDefaults.IconSpacing))
                }
                Text(label(option))
            }
        }
    }
}
