package myoshu.design

import androidx.compose.animation.core.tween
import androidx.compose.foundation.lazy.LazyItemScope
import androidx.compose.ui.Modifier

/**
 * How a list's rows move when the list changes (a game moving to another group, a filter hiding
 * rows, a challenge withdrawn): rows that stay slide to their new places, rows that go fade out
 * first, and new rows fade in once the rows sliding past them have mostly gone by. The slide is the motion scheme's
 * spatial spring, so a second change mid-slide carries on smoothly from where the row is. [scope] is the list item's own.
 */
fun Modifier.itemMotion(scope: LazyItemScope): Modifier = with(scope) {
    this@itemMotion.animateItem(
        fadeInSpec = tween(FADE_IN_MS, delayMillis = FADE_IN_DELAY_MS),
        placementSpec = MyoshuMotion.defaultSpatialSpec(),
        fadeOutSpec = tween(FADE_OUT_MS)
    )
}

private const val FADE_IN_DELAY_MS = 160
