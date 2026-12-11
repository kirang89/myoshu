package kimyou.design

import androidx.annotation.DrawableRes
import androidx.compose.animation.animateColorAsState
import androidx.compose.foundation.background
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.chrisbanes.haze.HazeState

/**
 * A pill of icons floating over the bottom of the screen, above the gesture bar, on frosted glass
 * (Glass.kt) that blurs what [haze]'s sources draw behind it, or on the solid tint when not [blur].
 * Screens under it leave [floatingNavBarClearance] at the end of their scrolling content, so their
 * last row can scroll clear of it.
 */
@Composable
fun FloatingNavBar(haze: HazeState, blur: Boolean, modifier: Modifier = Modifier, content: @Composable RowScope.() -> Unit) {
    val look = MaterialTheme.colorScheme.glass(ink = MaterialTheme.colorScheme.onSurface)
    Row(
        modifier
            .windowInsetsPadding(WindowInsets.navigationBars)
            .padding(start = BAR_INSET, end = BAR_INSET, bottom = BAR_GAP)
            .widthIn(max = BAR_MAX_WIDTH)
            .fillMaxWidth()
            .height(BAR_HEIGHT)
            .glass(look, CircleShape, haze, blur)
            .padding(horizontal = 8.dp),
        horizontalArrangement = Arrangement.SpaceAround,
        verticalAlignment = Alignment.CenterVertically,
        content = content
    )
}

/**
 * One icon on the bar, with [label] for TalkBack. A tab ([selected] is its state) shows a pill
 * behind its icon while it's the screen showing; an action (null) is a plain button.
 */
@Composable
fun RowScope.FloatingNavItem(@DrawableRes icon: Int, label: String, selected: Boolean?, onClick: () -> Unit) {
    val interactions = remember { MutableInteractionSource() }
    val colours = MaterialTheme.colorScheme
    val on = selected == true
    val pill by animateColorAsState(
        if (on) colours.secondaryContainer else Color.Transparent,
        MaterialTheme.motionScheme.defaultEffectsSpec(),
        label = "pill"
    )
    val ink by animateColorAsState(
        if (on) colours.onSecondaryContainer else colours.onSurface,
        MaterialTheme.motionScheme.defaultEffectsSpec(),
        label = "ink"
    )
    val press = if (selected == null) {
        Modifier.selectable(false, interactionSource = interactions, indication = null, role = Role.Button, onClick = onClick)
    } else {
        Modifier.selectable(on, interactionSource = interactions, indication = null, role = Role.Tab, onClick = onClick)
    }
    Box(
        Modifier
            .weight(1f)
            .fillMaxHeight()
            .then(press)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center
    ) {
        Box(
            Modifier
                .size(PILL_WIDTH, PILL_HEIGHT)
                .clip(CircleShape)
                .background(pill)
                .indication(interactions, ripple()),
            contentAlignment = Alignment.Center
        ) {
            Icon(painterResource(icon), contentDescription = null, tint = ink)
        }
    }
}

/** How much room to leave under scrolling content for the bar: the bar, the gap under it, the gesture bar, and a little air. */
@Composable
fun floatingNavBarClearance(): Dp =
    WindowInsets.navigationBars.asPaddingValues().calculateBottomPadding() + BAR_GAP + BAR_HEIGHT + CLEARANCE_AIR

/** Material 3 Expressive's floating toolbar is 64dp tall, 16dp in from the screen's edges. */
private val BAR_HEIGHT = 64.dp
private val BAR_INSET = 16.dp
private val BAR_GAP = 8.dp
private val BAR_MAX_WIDTH = 480.dp
private val CLEARANCE_AIR = 16.dp

/** The navigation bar's active indicator. */
private val PILL_WIDTH = 56.dp
private val PILL_HEIGHT = 32.dp
