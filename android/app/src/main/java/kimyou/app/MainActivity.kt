package kimyou.app

import android.Manifest
import android.content.Intent
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.browser.auth.AuthTabIntent
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import kimyou.account.OgsOAuth
import kimyou.design.KimyouTheme
import kimyou.design.isDark
import kimyou.turns.TurnNotifications

/**
 * The one activity. It draws edge to edge (the screens keep clear of the system bars themselves),
 * and does what needs an activity: the sign-in Auth Tab, the notification permission, and opening
 * a game from a notification.
 */
class MainActivity : ComponentActivity() {
    private lateinit var app: AppController

    // Registered before the activity starts, as the Activity Result API requires.
    private val authTab = AuthTabIntent.registerActivityResultLauncher(this) { result ->
        app.finishSignIn(result.resultUri.takeIf { result.resultCode == AuthTabIntent.RESULT_OK })
    }

    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        app.notificationPermissionAnswered()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        app = AppController(applicationContext, lifecycleScope)
        app.notifications.createChannel()

        setContent {
            val theme by app.settings.theme.collectAsStateWithLifecycle()
            val dark = theme.isDark()
            // The system bars' icons follow the app's theme, which can differ from the system's.
            DisposableEffect(dark) {
                val bars = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { dark }
                enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
                onDispose {}
            }
            KimyouTheme(theme) {
                KimyouApp(app, platform)
            }
        }
        handle(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        handle(intent)
    }

    override fun onResume() {
        super.onResume()
        // The person may have changed notification settings while away.
        app.refreshNotificationPrompt()
    }

    override fun onDestroy() {
        app.destroy()
        super.onDestroy()
    }

    /** A notification tapped, or the sign-in redirect from a browser without Auth Tab. */
    private fun handle(intent: Intent?) {
        val data = intent?.data
        if (data?.scheme == OgsOAuth.REDIRECT_SCHEME) {
            app.finishSignIn(data)
            return
        }
        intent?.getLongExtra(TurnNotifications.EXTRA_GAME_ID, 0L)?.takeIf { it != 0L }?.let(app::openGame)
    }

    private val platform = object : PlatformActions {
        override fun signIn() {
            AuthTabIntent.Builder().build().launch(authTab, app.beginSignIn(), OgsOAuth.REDIRECT_SCHEME)
        }

        override fun askForNotifications() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                openNotificationSettings()
            }
        }

        override fun openNotificationSettings() {
            startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
        }

        override fun openGameOnOgs(gameId: Long) {
            startActivity(Intent(Intent.ACTION_VIEW, "https://online-go.com/game/$gameId".toUri()))
        }
    }
}
