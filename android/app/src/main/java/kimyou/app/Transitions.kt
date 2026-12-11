package kimyou.app

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutLinearInEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.navigation3.scene.Scene

/*
 * How screens change, after Material 3's transition patterns (m3.material.io/styles/motion/transitions).
 *
 * Moving into a screen and back out of it is "forward and backward": both screens slide a short way
 * along the x axis, the old one fading out quickly before the new one fades in, so the two are never
 * half-visible over each other. Back mirrors it. Signing in or out isn't a step in a hierarchy, so it
 * is "top level": the old screen fades out, then the new one fades in, with no movement. Nor is
 * going from one tab on the nav bar to another, which fades the same way. New game, opened from the
 * nav bar, rises from the bottom over the tab as the bar sinks away, and sinks back on back.
 */

/** Metadata on a screen that comes and goes with the top-level fade (signing in and out). */
const val TOP_LEVEL = "kimyou.topLevel"

/** Metadata on a tab's screen (Tabs.kt): going from one tab to another is a top-level fade too. */
const val TAB = "kimyou.tab"

/** Metadata on a screen that rises from the bottom over a tab (New game, from the nav bar). */
const val RISES = "kimyou.rises"

/** One screen opening over another. */
fun AnimatedContentTransitionScope<Scene<Screen>>.forward(slide: Int): ContentTransform = when {
    isTopLevel() -> topLevel()
    has(targetState, RISES) && has(initialState, TAB) -> rise()
    else -> sharedAxis(slide)
}

/** Back to the screen underneath, by the back button, the back gesture or the app. */
fun AnimatedContentTransitionScope<Scene<Screen>>.backward(slide: Int): ContentTransform = when {
    isTopLevel() -> topLevel()
    has(initialState, RISES) && has(targetState, TAB) -> sink()
    else -> sharedAxis(-slide)
}

private fun has(scene: Scene<Screen>, key: String): Boolean = scene.entries.lastOrNull()?.metadata?.get(key) == true

private fun AnimatedContentTransitionScope<Scene<Screen>>.isTopLevel(): Boolean {
    val scenes = listOf(initialState, targetState)
    return scenes.any { scene -> scene.entries.any { it.metadata[TOP_LEVEL] == true } } ||
        scenes.all { scene -> scene.entries.lastOrNull()?.metadata?.get(TAB) == true }
}

/** Both screens slide by [slide] px (negative for back); the old one fades out before the new one fades in. */
private fun sharedAxis(slide: Int): ContentTransform =
    (slideInHorizontally(tween(DURATION, easing = FastOutSlowInEasing)) { slide } + fadeIn(fadingIn()))
        .togetherWith(slideOutHorizontally(tween(DURATION, easing = FastOutSlowInEasing)) { -slide } + fadeOut(fadingOut()))

/** The new screen slides up from the bottom over the old, which stays where it is under it. */
private fun rise(): ContentTransform = ContentTransform(
    slideInVertically(tween(RISE_MS, easing = EmphasizedDecelerate)) { it },
    // Shown in full under the new screen until it's covered, then gone.
    fadeOut(tween(durationMillis = 1, delayMillis = RISE_MS))
)

/** The screen slides back down, off the bottom, uncovering the one under it; it stays on top as it goes. */
private fun sink(): ContentTransform = ContentTransform(
    EnterTransition.None,
    slideOutVertically(tween(SINK_MS, easing = EmphasizedAccelerate)) { it },
    targetContentZIndex = -1f
)

private fun topLevel(): ContentTransform = fadeIn(fadingIn()).togetherWith(fadeOut(fadingOut()))

private fun fadingOut() = tween<Float>(FADE_OUT, easing = FastOutLinearInEasing)

private fun fadingIn() = tween<Float>(DURATION - FADE_OUT, delayMillis = FADE_OUT, easing = LinearOutSlowInEasing)

/** Material's timings for these patterns: 300 ms in all, the first 90 ms of it fading the old screen out. */
internal const val DURATION = 300
private const val FADE_OUT = 90

/** Material's emphasized easing for a screen coming in (decelerating) and leaving (accelerating). */
private val EmphasizedDecelerate = CubicBezierEasing(0.05f, 0.7f, 0.1f, 1f)
private val EmphasizedAccelerate = CubicBezierEasing(0.3f, 0f, 0.8f, 0.15f)

/** Material's durations for emphasized motion across the screen: longer in, shorter out. */
private const val RISE_MS = 400
private const val SINK_MS = 250
