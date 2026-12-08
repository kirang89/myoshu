package kimyou.settings

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kimyou.R
import kimyou.design.FADE_IN_MS
import kimyou.design.FADE_OUT_MS
import kimyou.design.Palette
import kimyou.design.UNFOLD_MS
import kimyou.design.look

/**
 * The colour palettes as a row of swatches, each drawn in its own colours for the current mode
 * (light or dark), with its name and that mode's name under it: "Catppuccin", "Macchiato".
 */
@Composable
internal fun PalettePicker(selected: Palette, dark: Boolean, onSelect: (Palette) -> Unit) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(12.dp),
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .padding(horizontal = 4.dp)
    ) {
        Palette.entries.forEach { palette ->
            Swatch(palette, dark, palette == selected) { onSelect(palette) }
        }
    }
}

private val SWATCH_WIDTH = 104.dp
private val SWATCH_HEIGHT = 72.dp
private val SWATCH_SHAPE = RoundedCornerShape(16.dp)

@Composable
private fun Swatch(palette: Palette, dark: Boolean, selected: Boolean, onClick: () -> Unit) {
    val scheme = palette.look(dark).scheme
    val (name, mode) = palette.names(dark)
    // The ring thickens and takes the accent colour as a swatch is chosen, and the last one's eases back.
    val check by animateFloatAsState(
        if (selected) 1f else 0f,
        tween(if (selected) FADE_IN_MS else FADE_OUT_MS),
        label = "check"
    )
    val ring by animateDpAsState(if (selected) 3.dp else 1.dp, tween(UNFOLD_MS, easing = FastOutSlowInEasing), label = "ring")
    val ringColour by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
        tween(UNFOLD_MS, easing = FastOutSlowInEasing),
        label = "ring colour"
    )
    Column(
        Modifier
            .width(SWATCH_WIDTH)
            .clip(SWATCH_SHAPE)
            .selectable(selected = selected, role = Role.RadioButton, onClick = onClick)
    ) {
        Box(
            Modifier
                .size(SWATCH_WIDTH, SWATCH_HEIGHT)
                .clip(SWATCH_SHAPE)
                .background(scheme.surface)
                .border(width = ring, color = ringColour, shape = SWATCH_SHAPE)
                .padding(12.dp)
        ) {
            // A button in the primary colour, and dots for the other accents.
            Box(
                Modifier
                    .size(width = 48.dp, height = 14.dp)
                    .background(scheme.primary, CircleShape)
            )
            Row(Modifier.align(Alignment.BottomStart), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                listOf(scheme.secondary, scheme.tertiary, scheme.error).forEach { Dot(it) }
            }
            // The check fades in and out with the ring; it has no label to read, so it can stay.
            Icon(
                painterResource(R.drawable.ic_check),
                contentDescription = null,
                tint = scheme.onSurface,
                modifier = Modifier
                    .align(Alignment.BottomEnd)
                    .size(18.dp)
                    .graphicsLayer { alpha = check }
            )
        }
        Spacer(Modifier.height(8.dp))
        Text(name, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
        Text(
            mode,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.padding(bottom = 4.dp)
        )
    }
}

@Composable
private fun Dot(colour: Color) {
    Box(
        Modifier
            .size(12.dp)
            .background(colour, CircleShape)
    )
}

@Composable
private fun Palette.names(dark: Boolean): Pair<String, String> {
    val (name, light, darkName) = when (this) {
        Palette.KIMYOU -> Triple(R.string.palette_kimyou, R.string.palette_kimyou_light, R.string.palette_kimyou_dark)
        Palette.PAPER -> Triple(R.string.palette_paper, R.string.palette_paper_light, R.string.palette_paper_dark)
        Palette.CATPPUCCIN -> Triple(R.string.palette_catppuccin, R.string.palette_catppuccin_light, R.string.palette_catppuccin_dark)
        Palette.ROSE_PINE -> Triple(R.string.palette_rose_pine, R.string.palette_rose_pine_light, R.string.palette_rose_pine_dark)
        Palette.GRUVBOX -> Triple(R.string.palette_gruvbox, R.string.palette_gruvbox_light, R.string.palette_gruvbox_dark)
        Palette.KANAGAWA -> Triple(R.string.palette_kanagawa, R.string.palette_kanagawa_light, R.string.palette_kanagawa_dark)
    }
    return stringResource(name) to stringResource(if (dark) darkName else light)
}
