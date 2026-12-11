package myoshu.design

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.SizeTransform
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.IntSize

/**
 * Content that comes and goes in place (the game's buttons and message, a form's extra fields, a
 * setting's note): it unfolds downwards and folds back up rather than popping in, after Material 3's
 * enter and exit pattern, which expands components along one axis, on the motion scheme's spatial
 * spring. The fades are short, and the old content is gone before the new fades in. The same [value] again changes nothing.
 */
@Composable
fun <T> Unfold(value: T, modifier: Modifier = Modifier, content: @Composable (T) -> Unit) {
    val unfold = MaterialTheme.motionScheme.defaultSpatialSpec<IntSize>()
    AnimatedContent(
        value,
        modifier.fillMaxWidth(),
        transitionSpec = {
            fadeIn(tween(FADE_IN_MS, delayMillis = FADE_OUT_MS))
                .togetherWith(fadeOut(tween(FADE_OUT_MS)))
                .using(SizeTransform(clip = true) { _, _ -> unfold })
        },
        contentAlignment = Alignment.TopCenter,
        label = "unfold"
    ) { content(it) }
}

/** Short fades, as Material 3 asks of things entering and leaving: out quickly, then in. */
const val FADE_OUT_MS = 90
const val FADE_IN_MS = 160
