package myoshu.app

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
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.core.net.toUri
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.lifecycleScope
import java.io.IOException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import myoshu.BuildConfig
import myoshu.account.OgsOAuth
import myoshu.core.BoardStyle
import myoshu.design.MyoshuTheme
import myoshu.design.ThemeChoice
import myoshu.design.isDark
import myoshu.game.SgfDownload
import myoshu.games.GamesFixtures
import myoshu.ogs.OgsApi
import myoshu.ogs.OgsServer
import myoshu.ogs.SgfResult
import myoshu.turns.TurnNotifications

/**
 * The one activity. It draws edge to edge (the screens keep clear of the system bars themselves),
 * and does what needs an activity: the sign-in Auth Tab, the notification permission, and opening
 * a game from a notification.
 */
class MainActivity : ComponentActivity() {
    private lateinit var app: AppController

    // Registered before the activity starts, as the Activity Result API requires.
    private val authTab = AuthTabIntent.registerActivityResultLauncher(this) { result ->
        when (result.resultCode) {
            AuthTabIntent.RESULT_OK -> result.resultUri?.let(app::finishSignIn)

            AuthTabIntent.RESULT_VERIFICATION_FAILED, AuthTabIntent.RESULT_VERIFICATION_TIMED_OUT -> app.signInUnverified()

            // Closed, or a browser without Auth Tab, whose redirect comes as a link (handle).
            else -> Unit
        }
    }

    private val notificationPermission = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        app.notificationPermissionAnswered()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        // Before anything reads the server: AppController's account, the core, the turn check.
        if (BuildConfig.DEBUG && switchServer(intent)) return
        app = AppController(applicationContext, lifecycleScope)
        app.notifications.createChannel()

        setContent {
            val theme by app.settings.theme.collectAsStateWithLifecycle()
            val light by app.settings.lightPalette.collectAsStateWithLifecycle()
            val darkPalette by app.settings.darkPalette.collectAsStateWithLifecycle()
            val dark = theme.isDark()
            // The system bars' icons follow the app's theme, which can differ from the system's.
            DisposableEffect(dark) {
                val bars = SystemBarStyle.auto(Color.TRANSPARENT, Color.TRANSPARENT) { dark }
                enableEdgeToEdge(statusBarStyle = bars, navigationBarStyle = bars)
                onDispose {}
            }
            MyoshuTheme(theme, light, darkPalette) {
                // The theme's own background behind every screen. The window's is the system's light
                // or dark, which shows through screen transitions when the app's theme differs.
                Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
                    MyoshuApp(app, platform)
                }
            }
        }
        handle(intent)
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        if (BuildConfig.DEBUG && switchServer(intent)) return
        handle(intent)
    }

    override fun onResume() {
        super.onResume()
        // The person may have changed notification settings while away.
        app.refreshNotificationPrompt()
    }

    override fun onDestroy() {
        if (::app.isInitialized) app.destroy()
        super.onDestroy()
    }

    /**
     * A notification tapped, the sign-in redirect from a browser without Auth Tab (as an App Link,
     * or passed on to the app's scheme by the redirect page), or (debug)
     * `just login` and `just device look`.
     */
    private fun handle(intent: Intent?) {
        if (BuildConfig.DEBUG) applyDebugLook(intent)
        if (BuildConfig.DEBUG && intent?.hasExtra(DEBUG_ACCESS) == true) {
            app.useTokens(
                intent.getStringExtra(DEBUG_ACCESS).orEmpty(),
                intent.getStringExtra(DEBUG_REFRESH).orEmpty(),
                intent.getLongExtra(DEBUG_EXPIRES_IN, 0L)
            )
            // Used once: a recreated activity mustn't sign in again with tokens OGS has since replaced.
            listOf(DEBUG_ACCESS, DEBUG_REFRESH, DEBUG_EXPIRES_IN).forEach(intent::removeExtra)
            return
        }
        val data = intent?.data
        if (data != null && OgsOAuth.isRedirect(data.scheme, data.host, data.path)) {
            app.finishSignIn(data)
            return
        }
        intent?.getLongExtra(TurnNotifications.EXTRA_GAME_ID, 0L)?.takeIf { it != 0L }?.let(app::openGame)
    }

    /**
     * Debug builds: points the app at another OGS (`just device fake`: the fake OGS on the
     * computer; `just device real`: OGS again). The app restarts, so its account, the core and
     * the turn check all start over on the new server. True if it's restarting.
     */
    private fun switchServer(intent: Intent?): Boolean {
        val url = intent?.getStringExtra(DEBUG_SERVER)
        intent?.removeExtra(DEBUG_SERVER)
        val restart = url != null && OgsServer.choose(applicationContext, url)
        if (restart) {
            // The rest of the intent (the fake's sign-in tokens) goes to the restarted app.
            val again = Intent(intent).setClass(this, MainActivity::class.java)
            startActivity(again.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK))
            Runtime.getRuntime().exit(0)
        }
        return restart
    }

    /**
     * Debug builds: set the theme and board style from adb, as Settings would (tools/device.sh look),
     * and show a made-up games list (tools/device.sh games).
     */
    private fun applyDebugLook(intent: Intent?) {
        intent?.getStringExtra(DEBUG_THEME)?.let { name ->
            ThemeChoice.entries.firstOrNull { it.name.equals(name, ignoreCase = true) }?.let(app.settings::setTheme)
        }
        intent?.getStringExtra(DEBUG_BOARD)?.let { name ->
            BoardStyle.entries.firstOrNull { it.name.equals(name, ignoreCase = true) }?.let(app.settings::setBoardStyle)
        }
        intent?.getStringExtra(DEBUG_GAMES)?.let { name -> app.debugGames = GamesFixtures.named(name) }
        listOf(DEBUG_THEME, DEBUG_BOARD, DEBUG_GAMES).forEach { intent?.removeExtra(it) }
    }

    private val platform = object : PlatformActions {
        override fun signIn() {
            AuthTabIntent.Builder().build().launch(authTab, app.beginSignIn(), OgsOAuth.REDIRECT_HOST, OgsOAuth.REDIRECT_PATH)
        }

        override fun askForNotifications() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                notificationPermission.launch(Manifest.permission.POST_NOTIFICATIONS)
            } else {
                // Before Android 13 there's no permission to ask for, only the app's settings page.
                startActivity(Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(Settings.EXTRA_APP_PACKAGE, packageName))
            }
        }

        override fun openGameOnOgs(gameId: Long) {
            startActivity(Intent(Intent.ACTION_VIEW, "${OgsServer.current}/game/$gameId".toUri()))
        }

        override suspend fun downloadSgf(gameId: Long): SgfDownload = withContext(Dispatchers.IO) {
            try {
                when (val answer = OgsApi.sgf(gameId, app.account.accessToken())) {
                    is SgfResult.Sgf -> SgfDownload.Saved(saveToDownloads(answer.fileName, OgsApi.SGF_TYPE, answer.text))
                    SgfResult.Refused -> SgfDownload.Refused
                }
            } catch (expected: IOException) {
                SgfDownload.Failed
            }
        }

        override suspend fun saveSgf(fileName: String, text: String): SgfDownload = withContext(Dispatchers.IO) {
            try {
                SgfDownload.Saved(saveToDownloads(fileName, OgsApi.SGF_TYPE, text))
            } catch (expected: IOException) {
                SgfDownload.NotWritten
            }
        }
    }

    private companion object {
        // Sent by tools/ogs-login.ts (`just login`); only debug builds read them.
        const val DEBUG_ACCESS = "myoshu.debug.access"
        const val DEBUG_REFRESH = "myoshu.debug.refresh"
        const val DEBUG_EXPIRES_IN = "myoshu.debug.expires_in"

        // Sent by tools/device.sh (`just device fake` and `real`); only debug builds read it.
        const val DEBUG_SERVER = "myoshu.debug.server"

        // Sent by tools/device.sh (`just device look` and `games`); only debug builds read them.
        const val DEBUG_THEME = "myoshu.debug.theme"
        const val DEBUG_BOARD = "myoshu.debug.board"
        const val DEBUG_GAMES = "myoshu.debug.games"
    }
}
