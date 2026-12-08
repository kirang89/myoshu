package kimyou.design

import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.VisibilityThreshold
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.lazy.LazyItemScope
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.IntOffset

/**
 * How a list's rows move when the list changes (a game moving to another group, a filter hiding
 * rows, a challenge withdrawn): rows that stay slide to their new places, rows that go fade out
 * first, and new rows fade in once the rows sliding past them have mostly gone by. Simple and without bounce, as Material 3 asks of
 * frequent transitions: the slide is a spring only so that a second change mid-slide carries on
 * smoothly from where the row is. [scope] is the list item's own.
 */
fun Modifier.itemMotion(scope: LazyItemScope): Modifier = with(scope) {
    this@itemMotion.animateItem(
        fadeInSpec = tween(FADE_IN_MS, delayMillis = FADE_IN_DELAY_MS),
        placementSpec = spring(
            dampingRatio = Spring.DampingRatioNoBouncy,
            stiffness = Spring.StiffnessMedium,
            visibilityThreshold = IntOffset.VisibilityThreshold
        ),
        fadeOutSpec = tween(FADE_OUT_MS)
    )
}

private const val FADE_OUT_MS = 90
private const val FADE_IN_MS = 160
private const val FADE_IN_DELAY_MS = 160
