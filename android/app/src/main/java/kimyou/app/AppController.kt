package kimyou.app

import android.content.Context
import android.net.Uri
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.core.content.edit
import kimyou.account.Account
import kimyou.account.SignInOutcome
import kimyou.account.SignedInUser
import kimyou.core.AccountLine
import kimyou.core.CoreHost
import kimyou.core.CoreSession
import kimyou.core.GamesView
import kimyou.ogs.OgsServer
import kimyou.settings.AppSettings
import kimyou.signin.SignInState
import kimyou.turns.TurnCheckWorker
import kimyou.turns.TurnNotifications
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.launch

/** The app's screens, as keys on the back stack. */
sealed interface Screen {
    data object SignIn : Screen

    data object Games : Screen

    data class Game(val id: Long) : Screen

    data object NewGame : Screen

    data object CreateChallenge : Screen

    data object PastGames : Screen

    data object Profile : Screen

    data object Settings : Screen
}

/**
 * Ties the domains together, so none of them knows the others: the account says who's signed in,
 * and this keeps the core's connection, the background turn check, the notifications and the back
 * stack in line with it. Screens get their state from here and send their actions here.
 */
// Each function is one thing a screen or the activity tells it; splitting them up would only move
// the wiring elsewhere.
@Suppress("TooManyFunctions")
class AppController(private val context: Context, private val scope: CoroutineScope) {
    val account = Account.get(context)
    val settings = AppSettings(context)
    val notifications = TurnNotifications(context)
    val core = CoreHost(
        context,
        object : CoreSession {
            override fun accessToken(): String = account.accessTokenBlocking()

            override fun tokenRefused() = account.sessionRefused()
        }
    )

    private val prefs = context.getSharedPreferences(OgsServer.prefsFor(context, "app"), Context.MODE_PRIVATE)
    private var applied: SignedInUser? = null

    val backStack = mutableStateListOf<Screen>(if (account.user.value == null) Screen.SignIn else Screen.Games)

    var signIn by mutableStateOf(SignInState(available = account.canSignIn))
        private set

    /**
     * Who the core last said is signed in, kept across launches: the games list shows it (and the
     * avatar, from its cache) at once, before the core has signed in to OGS again.
     */
    var lastAccount by mutableStateOf(savedAccount())
        private set

    /** Whether to ask, on the games screen, to turn notifications on. */
    var askForNotifications by mutableStateOf(false)
        private set

    /** Debug builds: a made-up games list shown in place of the real one (`just device games`). */
    var debugGames by mutableStateOf<GamesView?>(null)

    init {
        applied = account.user.value
        if (applied != null) startSession()
        refreshNotificationPrompt()
        scope.launch {
            account.user.collect { user ->
                if (user?.id != applied?.id) {
                    applied = user
                    if (user != null) signedIn() else signedOut()
                }
            }
        }
    }

    fun beginSignIn(): Uri {
        signIn = signIn.copy(error = null)
        return account.beginSignIn()
    }

    /**
     * The redirect from OGS. Closing the browser does nothing: the sign-in stays open, because
     * without Auth Tab the browser closes just before the redirect arrives as a link.
     */
    fun finishSignIn(redirect: Uri) {
        scope.launch {
            signIn = signIn.copy(working = true, error = null)
            val outcome = account.finishSignIn(redirect)
            signIn = signIn.copy(working = false, error = (outcome as? SignInOutcome.Failed)?.reason)
        }
    }

    /** The browser couldn't confirm that the redirect's site belongs to the app (its App Link). */
    fun signInUnverified() {
        signIn =
            signIn.copy(working = false, error = "Couldn't check the sign-in with kimyou.kirang.in. Check the connection and try again.")
    }

    /** Debug builds: tokens from `just login` (see MainActivity). */
    fun useTokens(access: String, refresh: String, expiresInSeconds: Long) {
        scope.launch {
            signIn = signIn.copy(working = true, error = null)
            val outcome = account.signInWithTokens(access, refresh, expiresInSeconds)
            signIn = signIn.copy(working = false, error = (outcome as? SignInOutcome.Failed)?.reason)
        }
    }

    fun signOut() {
        scope.launch { account.signOut() }
    }

    fun openGame(gameId: Long) {
        if (account.user.value == null || backStack.lastOrNull() == Screen.Game(gameId)) return
        backStack.removeAll { it is Screen.Game }
        backStack += Screen.Game(gameId)
    }

    /** A challenge was accepted: its game takes the place of the New game screens, so back returns to the games list. */
    fun challengeAccepted(gameId: Long) {
        selectTab(Tab.GAMES)
        openGame(gameId)
    }

    /** My challenge is posted: back to the games list, where it waits for an opponent. */
    fun challengePosted() = selectTab(Tab.GAMES)

    /** A tab on the nav bar: the back stack becomes [withTab]'s, keeping the screens it shares with it. */
    fun selectTab(tab: Tab) {
        val next = backStack.withTab(tab)
        val kept = backStack.zip(next).takeWhile { (now, then) -> now == then }.size
        while (backStack.size > kept) backStack.removeAt(backStack.lastIndex)
        backStack += next.drop(kept)
    }

    /** Opens a screen on top, unless it's showing already (a double tap). */
    fun show(screen: Screen) {
        if (backStack.lastOrNull() != screen) backStack += screen
    }

    fun back() {
        if (backStack.size > 1) backStack.removeAt(backStack.lastIndex)
    }

    fun notificationPermissionAnswered() {
        prefs.edit { putBoolean(NOTIFICATIONS_ASKED, true) }
        refreshNotificationPrompt()
    }

    fun dismissNotificationPrompt() = notificationPermissionAnswered()

    fun refreshNotificationPrompt() {
        askForNotifications = !notifications.allowed && !prefs.getBoolean(NOTIFICATIONS_ASKED, false)
    }

    fun destroy() = core.destroy()

    /** Keeps the signed-in player the core reported, if it's news. */
    fun accountReported(line: AccountLine) {
        if (line == lastAccount) return
        lastAccount = line
        prefs.edit {
            putString(ACCOUNT_NAME, line.name)
            putString(ACCOUNT_AVATAR, line.avatar)
        }
    }

    private fun savedAccount(): AccountLine? =
        prefs.getString(ACCOUNT_NAME, null)?.let { AccountLine(it, prefs.getString(ACCOUNT_AVATAR, null)) }

    private fun startSession() {
        core.openGames()
        TurnCheckWorker.schedule(context)
    }

    private fun signedIn() {
        core.reconnect()
        startSession()
        backStack.clear()
        backStack += Screen.Games
    }

    private fun signedOut() {
        lastAccount = null
        prefs.edit {
            remove(ACCOUNT_NAME)
            remove(ACCOUNT_AVATAR)
        }
        core.closeGames()
        core.reconnect()
        TurnCheckWorker.cancel(context)
        notifications.removeAll()
        backStack.clear()
        backStack += Screen.SignIn
    }

    private companion object {
        const val NOTIFICATIONS_ASKED = "notifications_asked"
        const val ACCOUNT_NAME = "account_name"
        const val ACCOUNT_AVATAR = "account_avatar"
    }
}
