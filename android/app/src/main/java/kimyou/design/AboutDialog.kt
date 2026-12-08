package kimyou.design

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.text.InlineTextContent
import androidx.compose.foundation.text.appendInlineContent
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.LinkAnnotation
import androidx.compose.ui.text.Placeholder
import androidx.compose.ui.text.PlaceholderVerticalAlign
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.TextLinkStyles
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.withLink
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.em
import kimyou.R

/** What Kimyou is: its version, where its code lives, and who made it. */
@Composable
fun AboutDialog(version: String, onDismiss: () -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(stringResource(R.string.about_title, stringResource(R.string.app_name), version)) },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                // A link reads as one: in the primary colour and underlined, as Material asks.
                val link = TextLinkStyles(SpanStyle(color = MaterialTheme.colorScheme.primary, textDecoration = TextDecoration.Underline))
                Text(
                    buildAnnotatedString { withLink(LinkAnnotation.Url(SOURCE_URL, link)) { append(SOURCE_LABEL) } },
                    style = MaterialTheme.typography.bodyLarge
                )
                val love = stringResource(R.string.about_love)
                Text(
                    buildAnnotatedString {
                        append(stringResource(R.string.about_built_with))
                        append(' ')
                        appendInlineContent(HEART, love)
                        append(' ')
                        append(stringResource(R.string.about_by))
                    },
                    inlineContent = mapOf(HEART to heart()),
                    style = MaterialTheme.typography.bodyLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
            }
        },
        confirmButton = { TextButton(onClick = onDismiss) { Text(stringResource(R.string.close)) } }
    )
}

/** A heart in the run of text, the size of a capital letter. */
@Composable
private fun heart(): InlineTextContent {
    val colour = MaterialTheme.colorScheme.error
    return InlineTextContent(Placeholder(1.em, 1.em, PlaceholderVerticalAlign.TextCenter)) {
        Icon(painterResource(R.drawable.ic_heart), contentDescription = null, tint = colour, modifier = Modifier.fillMaxSize())
    }
}

private const val HEART = "heart"
private const val SOURCE_URL = "https://github.com/kirang89/kimyou"
private const val SOURCE_LABEL = "github.com/kirang89/kimyou"
