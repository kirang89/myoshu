package kimyou.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.only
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
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.MediumFlexibleTopAppBar
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScaffoldDefaults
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
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import kimyou.R
import kimyou.core.BoardStyle
import kimyou.design.ConfirmDialog
import kimyou.design.ConnectedChoice
import kimyou.design.Palette
import kimyou.design.ThemeChoice
import kimyou.design.Unfold

/** What the settings screen shows. */
data class SettingsState(val theme: ThemeChoice, val lightPalette: Palette, val darkPalette: Palette, val boardStyle: BoardStyle)

/** What the settings screen can ask for. */
interface SettingsActions {
    fun setTheme(choice: ThemeChoice)

    /** The palette for dark mode, or for light. */
    fun setPalette(dark: Boolean, palette: Palette)

    fun setBoardStyle(style: BoardStyle)

    fun openNotificationSettings()
}

/**
 * Appearance and notifications. It's a tab on the nav bar, so it has no back arrow; its content runs
 * under the bar and leaves [bottomSpace] at its end to scroll clear of it.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SettingsScreen(state: SettingsState, bottomSpace: Dp, actions: SettingsActions) {
    val scroll = TopAppBarDefaults.exitUntilCollapsedScrollBehavior()
    Scaffold(
        modifier = Modifier.nestedScroll(scroll.nestedScrollConnection),
        topBar = {
            MediumFlexibleTopAppBar(
                title = { Text(stringResource(R.string.settings_title)) },
                scrollBehavior = scroll
            )
        },
        // The content goes under the gesture bar; bottomSpace keeps its end clear.
        contentWindowInsets = ScaffoldDefaults.contentWindowInsets.only(WindowInsetsSides.Top + WindowInsetsSides.Horizontal)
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
                    .padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = bottomSpace)
            ) {
                Section(R.string.settings_appearance)
                Label(R.string.settings_theme)
                ConnectedChoice(
                    options = ThemeChoice.entries,
                    selected = state.theme,
                    label = { stringResource(it.label) },
                    onSelect = actions::setTheme
                )
                // Both, whichever mode shows: System switches between them with the phone.
                Spacer(Modifier.height(16.dp))
                Label(R.string.settings_light_colours)
                ConnectedChoice(
                    options = Palette.entries,
                    selected = state.lightPalette,
                    label = { stringResource(it.label) },
                    onSelect = { actions.setPalette(dark = false, palette = it) }
                )
                Spacer(Modifier.height(16.dp))
                Label(R.string.settings_dark_colours)
                ConnectedChoice(
                    options = Palette.entries,
                    selected = state.darkPalette,
                    label = { stringResource(it.label) },
                    onSelect = { actions.setPalette(dark = true, palette = it) }
                )
                Spacer(Modifier.height(16.dp))
                Label(R.string.settings_board)
                ConnectedChoice(
                    options = BoardStyle.entries,
                    selected = state.boardStyle,
                    label = { stringResource(it.label) },
                    onSelect = actions::setBoardStyle
                )
                Unfold(state.boardStyle == BoardStyle.REALISTIC) { realistic ->
                    if (realistic) {
                        Text(
                            stringResource(R.string.board_realistic_note),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 8.dp)
                        )
                    }
                }

                Section(R.string.settings_notifications)
                SegmentedListItem(
                    onClick = actions::openNotificationSettings,
                    shapes = ListItemDefaults.segmentedShapes(index = 0, count = 1),
                    supportingContent = { Text(stringResource(R.string.settings_notifications_text)) },
                    trailingContent = { Icon(painterResource(R.drawable.ic_open_in_new), contentDescription = null) }
                ) { Text(stringResource(R.string.settings_notifications)) }
            }
        }
    }
}

private val ThemeChoice.label: Int
    get() = when (this) {
        ThemeChoice.SYSTEM -> R.string.theme_system
        ThemeChoice.LIGHT -> R.string.theme_light
        ThemeChoice.DARK -> R.string.theme_dark
    }

private val Palette.label: Int
    get() = when (this) {
        Palette.KIMYOU -> R.string.palette_kimyou
        Palette.MONOCHROME -> R.string.palette_monochrome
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
            .padding(top = 24.dp, bottom = 12.dp)
            .semantics { heading() }
    )
}

@Composable
private fun Label(text: Int) {
    Text(stringResource(text), style = MaterialTheme.typography.bodyLarge, modifier = Modifier.padding(bottom = 8.dp))
}
