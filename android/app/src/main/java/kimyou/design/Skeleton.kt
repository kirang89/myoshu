package kimyou.design

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SegmentedListItem
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.CompositingStrategy
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/*
 * Skeleton loaders, after Material 3's: while a screen loads, plain shapes stand where its content
 * will be, with a faint highlight passing over them from the top left to the bottom right. Once the
 * content arrives it fades in over them (SkeletonFade), so nothing pops in or shifts.
 */

/** The colour of a skeleton's shapes. */
val skeletonShade: Color
    @Composable get() = MaterialTheme.colorScheme.surfaceContainerHigh

/**
 * Shows [skeleton] until [loading] is false, then fades [content] in over it in one go while the
 * skeleton fades out over the first half (content with no background of its own would otherwise
 * show the skeleton through it). Content that's there from the start shows without a fade.
 */
@Composable
fun SkeletonFade(
    loading: Boolean,
    modifier: Modifier,
    contentAlignment: Alignment = Alignment.TopCenter,
    skeleton: @Composable BoxScope.() -> Unit,
    content: @Composable BoxScope.() -> Unit
) {
    val reveal = remember { Animatable(if (loading) 0f else 1f) }
    LaunchedEffect(loading) {
        if (loading) reveal.snapTo(0f) else reveal.animateTo(1f, tween(REVEAL_MS, easing = FastOutSlowInEasing))
    }
    Box(modifier) {
        if (reveal.value < SKELETON_SHARE) {
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = 1f - reveal.value / SKELETON_SHARE }, contentAlignment) { skeleton() }
        }
        if (!loading) {
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = reveal.value }, contentAlignment) { content() }
        }
    }
}

/** How long content takes to fade in over its skeleton. */
const val REVEAL_MS = 400

/** How far into the content's fade in the skeleton has gone. */
const val SKELETON_SHARE = 0.5f

/** Draws [content], then a soft diagonal highlight that moves across it, only where it has drawn. */
@Composable
fun Sweep(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    val highlight = MaterialTheme.colorScheme.onSurface.copy(alpha = HIGHLIGHT_ALPHA)
    val progress by rememberInfiniteTransition(label = "skeleton").animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(tween(SWEEP_MS, delayMillis = PAUSE_MS, easing = LinearEasing)),
        label = "sweep"
    )
    Box(
        modifier
            // Offscreen, so the highlight can be drawn onto the shapes alone (SrcAtop).
            .graphicsLayer { compositingStrategy = CompositingStrategy.Offscreen }
            .drawWithContent {
                drawContent()
                // Points along the diagonal by x + y: the band's middle moves from before the top
                // left corner to past the bottom right one.
                val diagonal = size.width + size.height
                val band = diagonal * BAND
                val middle = -band + progress * (diagonal + 2 * band)
                val brush = Brush.linearGradient(
                    listOf(Color.Transparent, highlight, Color.Transparent),
                    start = Offset((middle - band) / 2, (middle - band) / 2),
                    end = Offset((middle + band) / 2, (middle + band) / 2)
                )
                drawRect(brush, blendMode = BlendMode.SrcAtop)
            }
    ) {
        content()
    }
}

/** A line of text's shape, centred in the height the text would take. */
@Composable
fun SkeletonBar(width: Dp, modifier: Modifier = Modifier, lineHeight: Dp = 16.dp) {
    Box(modifier.height(lineHeight), contentAlignment = Alignment.CenterStart) {
        Box(Modifier.size(width, BAR_HEIGHT).background(skeletonShade, MaterialTheme.shapes.small))
    }
}

@Composable
fun SkeletonCircle(size: Dp) {
    Box(Modifier.size(size).background(skeletonShade, CircleShape))
}

/**
 * A list row's shape, in the same list item as the real rows so it's the same size: a stone, a
 * line for the name and one for the details, and, with [trailing], a short line at the end.
 * Widths vary by [index] so a column of them reads as a list, not a pattern.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SkeletonRow(index: Int, count: Int, modifier: Modifier = Modifier, trailing: Boolean = false) {
    SegmentedListItem(
        shapes = ListItemDefaults.segmentedShapes(index = index, count = count),
        modifier = modifier.padding(bottom = ListItemDefaults.SegmentedGap),
        // No container: the highlight is drawn over whatever is opaque, and should pass over the
        // shapes alone, not light up each row's box.
        colors = ListItemDefaults.segmentedColors(containerColor = Color.Transparent),
        leadingContent = { SkeletonCircle(28.dp) },
        trailingContent = if (trailing) {
            { SkeletonBar(64.dp) }
        } else {
            null
        },
        supportingContent = { SkeletonBar(SUPPORTING_WIDTHS[index % SUPPORTING_WIDTHS.size], lineHeight = 20.dp) }
    ) {
        SkeletonBar(HEADLINE_WIDTHS[index % HEADLINE_WIDTHS.size], lineHeight = 24.dp)
    }
}

/**
 * A screen's skeleton: [content] with the highlight passing over it, read to screen readers as
 * [description] alone.
 */
@Composable
fun Skeleton(description: String, modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Sweep(modifier.clearAndSetSemantics { contentDescription = description }, content)
}

/** A block's shape, such as a chart's area or a grid of squares, the size [modifier] gives it. */
@Composable
fun SkeletonBlock(modifier: Modifier = Modifier, shape: Shape = MaterialTheme.shapes.small) {
    Box(modifier.background(skeletonShade, shape))
}

/** A list group's title, where its text would start. */
@Composable
fun SkeletonTitle(modifier: Modifier = Modifier) {
    SkeletonBar(72.dp, lineHeight = 20.dp, modifier = modifier)
}

/** A row of filter chips' shapes. */
@Composable
fun SkeletonChips(widths: List<Dp>, modifier: Modifier = Modifier) {
    // As tall as a chip's touch target, as the real row is.
    Row(modifier.height(48.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        widths.forEach { Box(Modifier.size(it, CHIP_HEIGHT).background(skeletonShade, MaterialTheme.shapes.small)) }
    }
}

private val BAR_HEIGHT = 14.dp
private val CHIP_HEIGHT = 32.dp
private val HEADLINE_WIDTHS = listOf(112.dp, 84.dp, 128.dp, 96.dp, 120.dp, 76.dp)
private val SUPPORTING_WIDTHS = listOf(184.dp, 156.dp, 200.dp, 168.dp, 140.dp)
private const val HIGHLIGHT_ALPHA = 0.06f

/** The highlight's width, as a share of the diagonal. */
private const val BAND = 0.2f
private const val SWEEP_MS = 1400
private const val PAUSE_MS = 400
