package kimyou.app

import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.ui.NavDisplay
import kimyou.BuildConfig
import kimyou.challenges.CreateChallengeActions
import kimyou.challenges.CreateChallengeScreen
import kimyou.challenges.NewGameActions
import kimyou.challenges.NewGameScreen
import kimyou.core.BoardLook
import kimyou.core.BoardStyle
import kimyou.core.CreateChallengeIntent
import kimyou.core.GameIntent
import kimyou.core.NewGameIntent
import kimyou.core.PastGamesIntent
import kimyou.core.ProfileHeader
import kimyou.core.ProfileIntent
import kimyou.design.Palette
import kimyou.design.ThemeChoice
import kimyou.design.isDark
import kimyou.game.GameActions
import kimyou.game.GameScreen
import kimyou.game.SgfDownload
import kimyou.games.GamesActions
import kimyou.games.GamesScreen
import kimyou.games.PastGamesActions
import kimyou.games.PastGamesScreen
import kimyou.profile.ProfileActions
import kimyou.profile.ProfileScreen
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

    suspend fun downloadSgf(gameId: Long): SgfDownload

    /** Saves an SGF made on the phone to Downloads. */
    suspend fun saveSgf(fileName: String, text: String): SgfDownload
}

/**
 * The screens, on Navigation 3: its back stack is the controller's. Transitions.kt says how screens
 * change; predictive back follows the back gesture with the same transition as back.
 */
@Composable
fun KimyouApp(app: AppController, platform: PlatformActions) {
    val slide = with(LocalDensity.current) { SLIDE.roundToPx() }
    NavDisplay(
        backStack = app.backStack,
        onBack = app::back,
        transitionSpec = { forward(slide) },
        popTransitionSpec = { backward(slide) },
        predictivePopTransitionSpec = { backward(slide) },
        entryProvider = { screen ->
            NavEntry(screen, metadata = if (screen == Screen.SignIn) mapOf(TOP_LEVEL to true) else emptyMap()) {
                when (screen) {
                    Screen.SignIn -> SignInScreen(app.signIn, onSignIn = platform::signIn)
                    Screen.Games -> Games(app, platform)
                    is Screen.Game -> Game(app, platform, screen.id)
                    Screen.NewGame -> NewGame(app)
                    Screen.CreateChallenge -> CreateChallenge(app)
                    Screen.PastGames -> PastGames(app)
                    Screen.Profile -> Profile(app)
                    Screen.Settings -> Settings(app, platform)
                }
            }
        }
    )
}

/** How far screens slide as they change: a hint of direction, not the width of the screen. */
private val SLIDE = 30.dp

@Composable
private fun Games(app: AppController, platform: PlatformActions) {
    val live by app.core.games.collectAsStateWithLifecycle()
    val view = app.debugGames ?: live
    val reported = live?.account
    LaunchedEffect(reported) { reported?.let(app::accountReported) }
    GamesScreen(
        view = view,
        account = reported ?: app.lastAccount,
        askForNotifications = app.askForNotifications,
        actions = object : GamesActions {
            override fun refresh() = app.core.refreshGames()

            override fun openGame(gameId: Long) = app.openGame(gameId)

            override fun newGame() = app.show(Screen.NewGame)

            override fun pastGames() = app.show(Screen.PastGames)

            override fun withdrawChallenge(challengeId: Long) = app.core.withdrawChallenge(challengeId)

            override fun openProfile() = app.show(Screen.Profile)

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
    val boardDrawn by app.core.boardDrawn.collectAsStateWithLifecycle()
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
        boardDrawn = boardDrawn == gameId,
        actions = object : GameActions {
            override fun send(intent: GameIntent) = app.core.send(intent)

            override fun openOnOgs() = platform.openGameOnOgs(gameId)

            override suspend fun downloadSgf() = platform.downloadSgf(gameId)

            override suspend fun downloadReviewSgf(fileName: String) =
                app.core.reviewSgf()?.let { platform.saveSgf(fileName, it) } ?: SgfDownload.NotWritten

            override fun back() = app.back()
        }
    )
}

@Composable
private fun NewGame(app: AppController) {
    val view by app.core.newGame.view.collectAsStateWithLifecycle()
    DisposableEffect(Unit) {
        app.core.newGame.open()
        onDispose { app.core.newGame.close() }
    }
    NewGameScreen(
        view = view,
        actions = object : NewGameActions {
            override fun send(intent: NewGameIntent) = app.core.newGame.send(intent)

            override fun gameStarted(gameId: Long) = app.challengeAccepted(gameId)

            override fun createChallenge() = app.show(Screen.CreateChallenge)

            override fun back() = app.back()
        }
    )
}

@Composable
private fun PastGames(app: AppController) {
    val view by app.core.pastGames.view.collectAsStateWithLifecycle()
    DisposableEffect(Unit) {
        app.core.pastGames.open()
        onDispose { app.core.pastGames.close() }
    }
    PastGamesScreen(
        view = view,
        actions = object : PastGamesActions {
            override fun send(intent: PastGamesIntent) = app.core.pastGames.send(intent)

            override fun openGame(gameId: Long) = app.openGame(gameId)

            override fun back() = app.back()
        }
    )
}

@Composable
private fun Profile(app: AppController) {
    val view by app.core.profile.view.collectAsStateWithLifecycle()
    DisposableEffect(Unit) {
        app.core.profile.open()
        onDispose { app.core.profile.close() }
    }
    ProfileScreen(
        view = view,
        // Who I am is known before the profile is: the header shows at once.
        fallback = app.lastAccount?.let { ProfileHeader(it.name, flag = "", avatar = it.avatar) },
        version = BuildConfig.VERSION_NAME,
        actions = object : ProfileActions {
            override fun send(intent: ProfileIntent) = app.core.profile.send(intent)

            override fun openSettings() = app.show(Screen.Settings)

            override fun signOut() = app.signOut()

            override fun back() = app.back()
        }
    )
}

@Composable
private fun CreateChallenge(app: AppController) {
    val view by app.core.createChallenge.view.collectAsStateWithLifecycle()
    DisposableEffect(Unit) {
        app.core.createChallenge.open()
        onDispose { app.core.createChallenge.close() }
    }
    CreateChallengeScreen(
        view = view,
        actions = object : CreateChallengeActions {
            override fun send(intent: CreateChallengeIntent) = app.core.createChallenge.send(intent)

            override fun posted() = app.challengePosted()

            override fun close() = app.back()
        }
    )
}

@Composable
private fun Settings(app: AppController, platform: PlatformActions) {
    val theme by app.settings.theme.collectAsStateWithLifecycle()
    val palette by app.settings.palette.collectAsStateWithLifecycle()
    val style by app.settings.boardStyle.collectAsStateWithLifecycle()
    SettingsScreen(
        state = SettingsState(theme, palette, style),
        actions = object : SettingsActions {
            override fun setTheme(choice: ThemeChoice) = app.settings.setTheme(choice)

            override fun setPalette(palette: Palette) = app.settings.setPalette(palette)

            override fun setBoardStyle(style: BoardStyle) = app.settings.setBoardStyle(style)

            override fun openNotificationSettings() = platform.openNotificationSettings()

            override fun back() = app.back()
        }
    )
}
