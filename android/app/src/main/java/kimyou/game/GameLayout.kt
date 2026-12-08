package kimyou.game

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * Where everything on the game screen goes: the board edge to edge with a player above and below
 * it and the rest under them, or, when the screen is wide and short (a phone on its side, a
 * tablet, a foldable open), the board beside the players and the rest. The game and its loading
 * skeleton both use it, so the skeleton's shapes are where the game's content will be.
 */
@Composable
internal fun GameLayout(
    boardAspect: Float,
    modifier: Modifier,
    board: @Composable (Modifier) -> Unit,
    player: @Composable (top: Boolean) -> Unit,
    rest: @Composable ColumnScope.() -> Unit
) {
    BoxWithConstraints(modifier) {
        val twoPanes = maxWidth >= 600.dp && maxWidth > maxHeight
        if (twoPanes) {
            Row(Modifier.fillMaxSize().padding(16.dp), horizontalArrangement = Arrangement.spacedBy(24.dp)) {
                board(Modifier.fillMaxHeight().aspectRatio(boardAspect, matchHeightConstraintsFirst = true))
                Column(
                    Modifier.fillMaxHeight().widthIn(max = 480.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.Center
                ) {
                    player(true)
                    player(false)
                    rest()
                    Spacer(Modifier.size(16.dp))
                }
            }
        } else {
            Column(
                Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState()),
                horizontalAlignment = Alignment.CenterHorizontally
            ) {
                // Not stretched across a tablet in portrait: the board stays a comfortable size.
                Column(Modifier.widthIn(max = 640.dp)) {
                    val inset = Modifier.padding(horizontal = 16.dp)
                    Box(inset) { player(true) }
                    // Edge to edge on a phone, unlike the rest: the board is what the screen is
                    // for, and on 19x19 every point is a tap target.
                    board(Modifier.fillMaxWidth().aspectRatio(boardAspect))
                    Column(inset) {
                        player(false)
                        rest()
                        Spacer(Modifier.size(16.dp))
                    }
                }
            }
        }
    }
}

/**
 * The game's shape while it loads, after Material 3's skeleton loaders: the players, the board and
 * the move navigation as plain shapes where they will be, with a faint highlight passing over them
 * from the top left to the bottom right. The game fades in over it once its board is drawn.
 */
@Composable
internal fun GameSkeleton(boardAspect: Float, description: String, modifier: Modifier) {
    val shade = MaterialTheme.colorScheme.surfaceContainerHigh
    Sweep(
        modifier.semantics {
            contentDescription = description
            liveRegion = LiveRegionMode.Polite
        }
    ) {
        GameLayout(
            boardAspect,
            Modifier.fillMaxSize(),
            board = { Box(it.background(shade)) },
            player = { PlayerSkeleton(shade) }
        ) {
            // The move navigation: a bar where "Move 25/25" and its arrows will be.
            Box(
                Modifier
                    .fillMaxWidth()
                    .padding(vertical = 4.dp)
                    .height(48.dp),
                contentAlignment = Alignment.Center
            ) {
                Bar(shade, 160.dp)
            }
        }
    }
}

/** A player row's shape: the stone, the name, and the clock at the end (see PlayerRow). */
@Composable
private fun PlayerSkeleton(shade: Color) {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(vertical = 6.dp)
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        Box(Modifier.size(24.dp).background(shade, CircleShape))
        Spacer(Modifier.width(12.dp))
        Bar(shade, 112.dp)
        Spacer(Modifier.weight(1f))
        Bar(shade, 56.dp)
    }
}

@Composable
private fun Bar(shade: Color, width: Dp, shape: Shape = MaterialTheme.shapes.small) {
    Box(Modifier.size(width, 16.dp).background(shade, shape))
}

/** Draws [content], then a soft diagonal highlight that moves across it, only where it has drawn. */
@Composable
private fun Sweep(modifier: Modifier, content: @Composable () -> Unit) {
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

private const val HIGHLIGHT_ALPHA = 0.06f

/** The highlight's width, as a share of the diagonal. */
private const val BAND = 0.2f
private const val SWEEP_MS = 1400
private const val PAUSE_MS = 400
