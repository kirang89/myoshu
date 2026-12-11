package myoshu.design

import androidx.annotation.DrawableRes
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.indication
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.asPaddingValues
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.onPlaced
import androidx.compose.ui.layout.positionInParent
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.chrisbanes.haze.HazeState
import kotlinx.coroutines.launch

/**
 * A small pill of icons, as wide as they need, centred over the bottom of the screen above the
 * gesture bar, on frosted glass (Glass.kt) that blurs what [haze]'s sources draw behind it, or on
 * the solid tint when not [blur]. While [hidden] it sinks below the screen's edge, shrinking a
 * little and fading as it goes, and rises back with a soft settle. Screens under it leave
 * [floatingNavBarClearance] at the end of their scrolling content, so their last row can scroll
 * clear of it. The selected tab's pill is the bar's, not each icon's: it slides from one icon to
 * the next, its leading edge a little ahead of its trailing one, so it stretches and settles.
 */
@Composable
fun FloatingNavBar(
    haze: HazeState,
    blur: Boolean,
    hidden: Boolean,
    modifier: Modifier = Modifier,
    content: @Composable RowScope.() -> Unit
) {
    val look = MaterialTheme.colorScheme.glass(ink = MaterialTheme.colorScheme.onSurface)
    val motion = MaterialTheme.motionScheme
    // Leaving is quick and doesn't bounce; coming back uses the springier default, so it settles.
    val away by animateFloatAsState(
        if (hidden) 1f else 0f,
        if (hidden) motion.fastSpatialSpec() else motion.defaultSpatialSpec(),
        label = "away"
    )
    val opacity by animateFloatAsState(
        if (hidden) 0f else 1f,
        if (hidden) motion.fastEffectsSpec() else motion.defaultEffectsSpec(),
        label = "opacity"
    )
    val indicator = remember { NavIndicator() }
    val pillColour = MaterialTheme.colorScheme.secondaryContainer
    val left = remember { Animatable(0f) }
    val right = remember { Animatable(0f) }
    val shown = remember { Animatable(0f) }
    val lead = motion.fastSpatialSpec<Float>()
    val trail = motion.defaultSpatialSpec<Float>()
    LaunchedEffect(indicator.target) {
        val target = indicator.target
        if (target == null) {
            shown.animateTo(0f, motion.fastEffectsSpec())
            return@LaunchedEffect
        }
        if (shown.value == 0f) {
            // First shown, or back after none was selected: it appears in place.
            left.snapTo(target.start)
            right.snapTo(target.end)
            shown.animateTo(1f, motion.defaultEffectsSpec())
            return@LaunchedEffect
        }
        val rightwards = target.start > left.value
        launch { left.animateTo(target.start, if (rightwards) trail else lead) }
        launch { right.animateTo(target.end, if (rightwards) lead else trail) }
    }
    Row(
        modifier
            .graphicsLayer {
                // Down past the screen's edge, from the bottom centre, so it sinks rather than slides.
                transformOrigin = TransformOrigin(0.5f, 1f)
                translationY = away * size.height
                val scale = 1f - AWAY_SHRINK * away.coerceIn(0f, 1f)
                scaleX = scale
                scaleY = scale
                alpha = opacity
            }
            .then(if (hidden) Modifier.clearAndSetSemantics {} else Modifier)
            .windowInsetsPadding(WindowInsets.navigationBars)
            .padding(bottom = BAR_GAP)
            .height(BAR_HEIGHT)
            .glass(look, CircleShape, haze, blur)
            .padding(horizontal = BAR_PADDING)
            .drawBehind {
                if (shown.value > 0f) {
                    val height = PILL_HEIGHT.toPx()
                    drawRoundRect(
                        pillColour,
                        topLeft = Offset(left.value, (size.height - height) / 2),
                        size = Size(right.value - left.value, height),
                        cornerRadius = CornerRadius(height / 2),
                        alpha = shown.value
                    )
                }
            },
        verticalAlignment = Alignment.CenterVertically
    ) {
        CompositionLocalProvider(LocalNavIndicator provides indicator) { content() }
    }
}

/** Where the selected tab's pill should be, across the bar in pixels; null while none is selected. */
private class NavIndicator {
    var target by mutableStateOf<Span?>(null)
}

private data class Span(val start: Float, val end: Float)

private val LocalNavIndicator = staticCompositionLocalOf<NavIndicator?> { null }

/**
 * One icon on the bar, with [label] for TalkBack. A tab ([selected] is its state) shows a pill
 * behind its icon while it's the screen showing; an action (null) is a plain button.
 */
@Composable
fun RowScope.FloatingNavItem(@DrawableRes icon: Int, label: String, selected: Boolean?, onClick: () -> Unit) {
    val interactions = remember { MutableInteractionSource() }
    val colours = MaterialTheme.colorScheme
    val on = selected == true
    // Where this icon's slot starts across the bar; the selected one moves the bar's pill to it.
    var slotStart by remember { mutableStateOf<Float?>(null) }
    val indicator = LocalNavIndicator.current
    val pillInset = with(LocalDensity.current) { ((ITEM_WIDTH - PILL_WIDTH) / 2).toPx() to PILL_WIDTH.toPx() }
    LaunchedEffect(on, slotStart) {
        val start = slotStart
        if (on && start != null && indicator != null) {
            indicator.target = Span(start + pillInset.first, start + pillInset.first + pillInset.second)
        }
    }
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
            .width(ITEM_WIDTH)
            .fillMaxHeight()
            .onPlaced { slotStart = it.positionInParent().x }
            .then(press)
            .semantics { contentDescription = label },
        contentAlignment = Alignment.Center
    ) {
        Box(
            Modifier
                .size(PILL_WIDTH, PILL_HEIGHT)
                .clip(CircleShape)
                // An action ripples; a tab's feedback is the pill sliding to it, and a ripple
                // where it's heading would read as a second pill.
                .then(if (selected == null) Modifier.indication(interactions, ripple()) else Modifier),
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

/**
 * Compact: 56dp tall and only as wide as its icons, each in a 56dp slot, so it takes little of the
 * screen and little of the eye. Every icon keeps a touch target well over 48dp.
 */
private val BAR_HEIGHT = 56.dp
private val ITEM_WIDTH = 56.dp
private val BAR_PADDING = 6.dp
private val BAR_GAP = 8.dp
private val CLEARANCE_AIR = 16.dp

/** The selected tab's indicator, narrower than the full bar's 56dp to suit the compact slots. */
private val PILL_WIDTH = 48.dp
private val PILL_HEIGHT = 32.dp

/** How much smaller the bar is when fully away. */
private const val AWAY_SHRINK = 0.1f
