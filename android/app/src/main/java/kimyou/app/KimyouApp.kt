package kimyou.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.ui.NavDisplay
import kimyou.BuildConfig
import kimyou.core.BoardLook
import kimyou.core.BoardStyle
import kimyou.core.GameIntent
import kimyou.design.ThemeChoice
import kimyou.design.isDark
import kimyou.game.GameActions
import kimyou.game.GameScreen
import kimyou.games.GamesActions
import kimyou.games.GamesScreen
import kimyou.settings.SettingsActions
import kimyou.settings.SettingsScreen
import kimyou.settings.SettingsState
import kimyou.signin.SignInScreen

/** What only the activity can do: open the browser and ask for permissions. */
interface PlatformActions {
    fun signIn()

    fun askForNotifications()

    fun openNotificationSettings()

    fun openGameOnOgs(gameId: Long)
}

/** The screens, on Navigation 3: its back stack is the controller's, and it animates predictive back. */
@Composable
fun KimyouApp(app: AppController, platform: PlatformActions) {
    NavDisplay(
        backStack = app.backStack,
        onBack = app::back,
        entryProvider = { screen ->
            NavEntry(screen) {
                when (screen) {
                    Screen.SignIn -> SignInScreen(app.signIn, onSignIn = platform::signIn)
                    Screen.Games -> Games(app, platform)
                    is Screen.Game -> Game(app, platform, screen.id)
                    Screen.Settings -> Settings(app, platform)
                }
            }
        }
    )
}

@Composable
private fun Games(app: AppController, platform: PlatformActions) {
    val view by app.core.games.collectAsStateWithLifecycle()
    GamesScreen(
        view = view,
        askForNotifications = app.askForNotifications,
        actions = object : GamesActions {
            override fun refresh() = app.core.refreshGames()

            override fun openGame(gameId: Long) = app.openGame(gameId)

            override fun openSettings() = app.openSettings()

            override fun signOut() = app.signOut()

            override fun allowNotifications() = platform.askForNotifications()

            override fun dismissNotificationsPrompt() = app.dismissNotificationPrompt()
        }
    )
}

@Composable
private fun Game(app: AppController, platform: PlatformActions, gameId: Long) {
    val view by app.core.game.collectAsStateWithLifecycle()
    val board by app.core.board.collectAsStateWithLifecycle()
    val boardAspect by app.core.boardAspect.collectAsStateWithLifecycle()
    val style by app.settings.boardStyle.collectAsStateWithLifecycle()
    val theme by app.settings.theme.collectAsStateWithLifecycle()
    val look = BoardLook(style, dark = theme.isDark())

    DisposableEffect(gameId) {
        app.core.openGame(gameId, look)
        onDispose { app.core.closeGame() }
    }
    LaunchedEffect(look) { app.core.restyle(look) }

    GameScreen(
        gameId = gameId,
        view = view?.takeIf { it.gameId == gameId },
        board = board,
        boardAspect = boardAspect,
        actions = object : GameActions {
            override fun send(intent: GameIntent) = app.core.send(intent)

            override fun openOnOgs() = platform.openGameOnOgs(gameId)

            override fun back() = app.back()
        }
    )
}

@Composable
private fun Settings(app: AppController, platform: PlatformActions) {
    val theme by app.settings.theme.collectAsStateWithLifecycle()
    val style by app.settings.boardStyle.collectAsStateWithLifecycle()
    val user by app.account.user.collectAsStateWithLifecycle()
    SettingsScreen(
        state = SettingsState(theme, style, user?.name, BuildConfig.VERSION_NAME),
        actions = object : SettingsActions {
            override fun setTheme(choice: ThemeChoice) = app.settings.setTheme(choice)

            override fun setBoardStyle(style: BoardStyle) = app.settings.setBoardStyle(style)

            override fun openNotificationSettings() = platform.openNotificationSettings()

            override fun signOut() = app.signOut()

            override fun back() = app.back()
        }
    )
}
