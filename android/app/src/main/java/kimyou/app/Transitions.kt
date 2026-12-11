package kimyou.app

import androidx.compose.animation.AnimatedContentTransitionScope
import androidx.compose.animation.ContentTransform
import androidx.compose.animation.core.FastOutLinearInEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.navigation3.scene.Scene

/*
 * How screens change, after Material 3's transition patterns (m3.material.io/styles/motion/transitions).
 *
 * Moving into a screen and back out of it is "forward and backward": both screens slide a short way
 * along the x axis, the old one fading out quickly before the new one fades in, so the two are never
 * half-visible over each other. Back mirrors it. Signing in or out isn't a step in a hierarchy, so it
 * is "top level": the old screen fades out, then the new one fades in, with no movement. Nor is
 * going from one tab on the nav bar to another, which fades the same way.
 */

/** Metadata on a screen that comes and goes with the top-level fade (signing in and out). */
const val TOP_LEVEL = "kimyou.topLevel"

/** Metadata on a tab's screen (Tabs.kt): going from one tab to another is a top-level fade too. */
const val TAB = "kimyou.tab"

/** One screen opening over another. */
fun AnimatedContentTransitionScope<Scene<Screen>>.forward(slide: Int): ContentTransform =
    if (isTopLevel()) topLevel() else sharedAxis(slide)

/** Back to the screen underneath, by the back button, the back gesture or the app. */
fun AnimatedContentTransitionScope<Scene<Screen>>.backward(slide: Int): ContentTransform =
    if (isTopLevel()) topLevel() else sharedAxis(-slide)

private fun AnimatedContentTransitionScope<Scene<Screen>>.isTopLevel(): Boolean {
    val scenes = listOf(initialState, targetState)
    return scenes.any { scene -> scene.entries.any { it.metadata[TOP_LEVEL] == true } } ||
        scenes.all { scene -> scene.entries.lastOrNull()?.metadata?.get(TAB) == true }
}

/** Both screens slide by [slide] px (negative for back); the old one fades out before the new one fades in. */
private fun sharedAxis(slide: Int): ContentTransform =
    (slideInHorizontally(tween(DURATION, easing = FastOutSlowInEasing)) { slide } + fadeIn(fadingIn()))
        .togetherWith(slideOutHorizontally(tween(DURATION, easing = FastOutSlowInEasing)) { -slide } + fadeOut(fadingOut()))

private fun topLevel(): ContentTransform = fadeIn(fadingIn()).togetherWith(fadeOut(fadingOut()))

private fun fadingOut() = tween<Float>(FADE_OUT, easing = FastOutLinearInEasing)

private fun fadingIn() = tween<Float>(DURATION - FADE_OUT, delayMillis = FADE_OUT, easing = LinearOutSlowInEasing)

/** Material's timings for these patterns: 300 ms in all, the first 90 ms of it fading the old screen out. */
private const val DURATION = 300
private const val FADE_OUT = 90
