package kimyou.signin

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import kimyou.R
import kimyou.design.Stone

/** What the sign-in screen shows. */
data class SignInState(val working: Boolean = false, val error: String? = null, val available: Boolean = true)

/**
 * The first screen: one action, signing in on online-go.com. The browser part happens in an Auth
 * Tab; this screen only starts it and shows how it went.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SignInScreen(state: SignInState, onSignIn: () -> Unit) {
    Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.surface) {
        Column(
            Modifier
                .safeDrawingPadding()
                .padding(horizontal = 24.dp, vertical = 32.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.Center
        ) {
            Hero()
            Spacer(Modifier.height(32.dp))
            Text(
                stringResource(R.string.app_name),
                style = MaterialTheme.typography.displayMediumEmphasized,
                color = MaterialTheme.colorScheme.onSurface
            )
            Spacer(Modifier.height(8.dp))
            Text(
                stringResource(R.string.sign_in_tagline),
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center
            )
            Spacer(Modifier.height(48.dp))

            if (state.working) {
                LoadingIndicator(Modifier.size(56.dp))
                Spacer(Modifier.height(12.dp))
                Text(stringResource(R.string.sign_in_working), style = MaterialTheme.typography.bodyLarge)
            } else {
                Button(
                    onClick = onSignIn,
                    enabled = state.available,
                    shapes = ButtonDefaults.shapes(),
                    contentPadding = ButtonDefaults.contentPaddingFor(ButtonDefaults.MediumContainerHeight),
                    modifier = Modifier
                        .widthIn(max = 420.dp)
                        .fillMaxWidth()
                        .heightIn(min = ButtonDefaults.MediumContainerHeight)
                ) {
                    Text(stringResource(R.string.sign_in_button), style = ButtonDefaults.textStyleFor(ButtonDefaults.MediumContainerHeight))
                }
            }

            Spacer(Modifier.height(24.dp))
            val note = when {
                !state.available -> stringResource(R.string.sign_in_unavailable)
                state.error != null -> state.error
                else -> stringResource(R.string.sign_in_explainer)
            }
            Text(
                note,
                style = MaterialTheme.typography.bodyMedium,
                color = if (state.error != null) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                textAlign = TextAlign.Center,
                modifier = Modifier
                    .widthIn(max = 420.dp)
                    .semantics { liveRegion = LiveRegionMode.Polite }
            )
        }
    }
}

/** A black and a white stone on one of Expressive's shapes. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun Hero() {
    Box(
        Modifier
            .size(160.dp)
            .background(MaterialTheme.colorScheme.primaryContainer, MaterialShapes.Cookie9Sided.toShape()),
        contentAlignment = Alignment.Center
    ) {
        Stone(black = true, size = 56.dp, modifier = Modifier.offset(x = (-16).dp, y = (-10).dp))
        Stone(black = false, size = 56.dp, modifier = Modifier.offset(x = 18.dp, y = 14.dp))
    }
}
