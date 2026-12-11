package kimyou.design

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import kimyou.R

/**
 * One line under a screen's top bar saying what's shown was saved, not live: "Offline · updated
 * 10:42". The core says when ([text] is "" while live); it slides away when OGS answers again.
 * It's washed in the palette's calm red (its loss colour, not the louder error red), so it's
 * noticed without alarming.
 */
@Composable
fun OfflineLine(text: String, modifier: Modifier = Modifier) {
    // Keeps the last text while the line slides away.
    var shown by remember { mutableStateOf(text) }
    if (text.isNotEmpty()) shown = text
    AnimatedVisibility(
        visible = text.isNotEmpty(),
        enter = expandVertically() + fadeIn(),
        exit = shrinkVertically() + fadeOut(),
        modifier = modifier
    ) {
        val colours = MaterialTheme.colorScheme
        // A dark surface needs more of the red to show it at all.
        val tint = if (colours.surface.luminance() < HALF) DARK_TINT else LIGHT_TINT
        val red = lerp(colours.loss, colours.onSurface, INK_MUTE)
        Surface(color = lerp(colours.surface, colours.loss, tint), modifier = Modifier.fillMaxWidth()) {
            Row(
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically
            ) {
                Icon(
                    painterResource(R.drawable.ic_cloud_off),
                    contentDescription = null,
                    modifier = Modifier.size(16.dp),
                    tint = red
                )
                Text(shown, style = MaterialTheme.typography.labelMedium, color = colours.onSurface)
            }
        }
    }
}

/** How much of the red is mixed into the surface behind the line, light and dark. */
private const val LIGHT_TINT = 0.1f
private const val DARK_TINT = 0.2f

/** How far the icon's red is drawn towards the text colour, to calm it. */
private const val INK_MUTE = 0.3f
private const val HALF = 0.5f
