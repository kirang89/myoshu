package kimyou

import android.Manifest
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import kimyou.account.AccountStore
import kimyou.turns.TurnCheckWorker
import kimyou.turns.TurnNotifications
import kimyou.webview.WebAppUi

/** The one activity: it hosts the app's UI and opens games from notifications. */
class MainActivity : ComponentActivity() {
    private lateinit var ui: AppUi

    /** Set when the UI died (the WebView's renderer was killed), so its state isn't saved. */
    private var uiGone = false

    private val askForNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        TurnNotifications(this).createChannel()

        ui = WebAppUi(this, onGone = ::restartUi)
        setContentView(ui.view)
        keepClearOfSystemBars()
        onBackPressedDispatcher.addCallback(this) {
            if (!ui.goBack()) finish()
        }
        ui.start(gameIdOf(intent), savedInstanceState)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            askForNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        }
        if (AccountStore(this).token.isNotBlank()) TurnCheckWorker.schedule(this)
    }

    /** A notification tapped while the app is open. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        gameIdOf(intent)?.let(ui::openGame)
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        if (!uiGone) ui.saveState(outState)
    }

    override fun onDestroy() {
        ui.destroy()
        super.onDestroy()
    }

    /** Starts over with a new UI, at my games, after the old one died. */
    private fun restartUi() {
        uiGone = true
        recreate()
    }

    /** Android 15 and later draw apps edge to edge; padding keeps the UI clear of the system bars. */
    private fun keepClearOfSystemBars() {
        ViewCompat.setOnApplyWindowInsetsListener(ui.view) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }
    }

    companion object {
        private const val EXTRA_GAME_ID = "game_id"

        fun openGameIntent(context: Context, gameId: Long): Intent =
            Intent(context, MainActivity::class.java).putExtra(EXTRA_GAME_ID, gameId)

        private fun gameIdOf(intent: Intent?): Long? = intent?.getLongExtra(EXTRA_GAME_ID, 0L)?.takeIf { it != 0L }
    }
}
