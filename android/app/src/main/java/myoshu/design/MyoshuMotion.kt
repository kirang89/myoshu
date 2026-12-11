package myoshu.design

import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.material3.MotionScheme

/**
 * Myoshu's motion: Material's spring system, tuned calm. Things that move or change size settle
 * into place with barely a sway, never a bounce; colour and opacity ease without overshoot. Every
 * Material component (switches, buttons, chips, the app bars) moves this way too, as do the app's
 * own animations, through the same tokens: fast for small things, slow for the whole screen.
 *
 * Fades that must run in turn (the old content out, then the new in) keep their timings, as
 * springs can't wait for one another.
 */
object MyoshuMotion : MotionScheme {
    override fun <T> defaultSpatialSpec(): FiniteAnimationSpec<T> = spring(SPATIAL_DAMPING, SPATIAL_DEFAULT)

    override fun <T> fastSpatialSpec(): FiniteAnimationSpec<T> = spring(SPATIAL_DAMPING, SPATIAL_FAST)

    override fun <T> slowSpatialSpec(): FiniteAnimationSpec<T> = spring(SPATIAL_DAMPING, SPATIAL_SLOW)

    override fun <T> defaultEffectsSpec(): FiniteAnimationSpec<T> = spring(Spring.DampingRatioNoBouncy, EFFECTS_DEFAULT)

    override fun <T> fastEffectsSpec(): FiniteAnimationSpec<T> = spring(Spring.DampingRatioNoBouncy, EFFECTS_FAST)

    override fun <T> slowEffectsSpec(): FiniteAnimationSpec<T> = spring(Spring.DampingRatioNoBouncy, EFFECTS_SLOW)
}

/**
 * Just under critical: things arrive with a soft settle and no visible bounce. Material's
 * expressive scheme uses 0.8, which bounces; standard uses 0.9.
 */
private const val SPATIAL_DAMPING = 0.92f

// Stiffness: Material's expressive speeds, so things are no slower than Material's own.
private const val SPATIAL_FAST = 800f
private const val SPATIAL_DEFAULT = 380f
private const val SPATIAL_SLOW = 200f

// Softer than Material's (3800, 1600, 800), so colour and opacity changes are noticed, not snapped.
private const val EFFECTS_FAST = 1600f
private const val EFFECTS_DEFAULT = 800f
private const val EFFECTS_SLOW = 400f
