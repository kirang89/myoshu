package myoshu.design

import android.view.accessibility.AccessibilityManager
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import kotlin.math.sign

/**
 * Whether something floating over a scrolling screen (the nav bar) should step out of the way:
 * hidden once the content has moved [threshold] px towards its end, shown again once it has moved
 * [threshold] back, and shown whenever a scroll runs into either end, so it's there when the list
 * is done. Small back-and-forth movements under the threshold change nothing.
 */
class HideOnScroll(private val threshold: Float) {
    var hidden by mutableStateOf(false)
        private set

    /** How far the content has moved in the current direction: negative towards the end. */
    private var travel = 0f

    /** The content moved by [deltaY] px (negative as it scrolls towards its end). */
    fun moved(deltaY: Float) {
        if (deltaY == 0f) return
        if (sign(deltaY) != sign(travel)) travel = 0f
        travel += deltaY
        if (travel <= -threshold) hidden = true
        if (travel >= threshold) hidden = false
    }

    /** A scroll had nothing left to move: the content is at its start or end. */
    fun reachedEdge() = show()

    fun show() {
        hidden = false
        travel = 0f
    }

    /** Listens to scrolling below it: what the content actually moved, and scrolls it couldn't take. */
    val connection = object : NestedScrollConnection {
        override fun onPostScroll(consumed: Offset, available: Offset, source: NestedScrollSource): Offset {
            if (consumed.y != 0f) {
                moved(consumed.y)
            } else if (available.y != 0f) {
                reachedEdge()
            }
            return Offset.Zero
        }
    }
}

/** A [HideOnScroll] with a threshold of [HIDE_AFTER]. */
@Composable
fun rememberHideOnScroll(): HideOnScroll {
    val threshold = with(LocalDensity.current) { HIDE_AFTER.toPx() }
    return remember(threshold) { HideOnScroll(threshold) }
}

/**
 * Whether TalkBack (or another touch-exploration service) is on. Then nothing should hide on
 * scroll: someone exploring by touch can't find a bar that left while they listened.
 */
@Composable
fun rememberTouchExploration(): Boolean {
    val context = LocalContext.current
    val accessibility = remember(context) { context.getSystemService(AccessibilityManager::class.java) }
    var exploring by remember(accessibility) { mutableStateOf(accessibility.isTouchExplorationEnabled) }
    DisposableEffect(accessibility) {
        val listener = AccessibilityManager.TouchExplorationStateChangeListener { exploring = it }
        accessibility.addTouchExplorationStateChangeListener(listener)
        onDispose { accessibility.removeTouchExplorationStateChangeListener(listener) }
    }
    return exploring
}

/** How far the content scrolls in one direction before the bar goes or comes back. */
private val HIDE_AFTER = 24.dp
