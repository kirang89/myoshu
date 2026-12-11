package kimyou.app

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.State
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.navigation3.runtime.NavEntry
import androidx.navigation3.ui.NavDisplay
import dev.chrisbanes.haze.HazeState
import dev.chrisbanes.haze.hazeSource
import dev.chrisbanes.haze.rememberHazeState
import kimyou.BuildConfig
import kimyou.R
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
import kimyou.design.FloatingNavBar
import kimyou.design.FloatingNavItem
import kimyou.design.HideOnScroll
import kimyou.design.Palette
import kimyou.design.ThemeChoice
import kimyou.design.floatingNavBarClearance
import kimyou.design.isDark
import kimyou.design.rememberBlurAllowed
import kimyou.design.rememberHideOnScroll
import kimyou.design.rememberTouchExploration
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
    // The nav bar floats over the tabs' screens, which are its glass's sources: it blurs them.
    val haze = rememberHazeState()
    val blur = rememberBlurAllowed()
    // Read inside the entries through state: Navigation keeps their content from the first composition.
    val blurring = rememberUpdatedState(blur)
    // Scrolling a tab's screen towards its end tucks the bar away; back, or to either end, brings it.
    val hide = rememberHideOnScroll()
    Box(Modifier.fillMaxSize()) {
        NavDisplay(
            backStack = app.backStack,
            onBack = app::back,
            transitionSpec = { forward(slide) },
            popTransitionSpec = { backward(slide) },
            predictivePopTransitionSpec = { backward(slide) },
            entryProvider = { screen ->
                NavEntry(screen, metadata = metadataOf(screen)) {
                    when (screen) {
                        Screen.SignIn -> SignInScreen(app.signIn, onSignIn = platform::signIn)
                        Screen.Games -> UnderBar(haze, blurring, hide) { Games(app, platform) }
                        is Screen.Game -> Game(app, platform, screen.id)
                        Screen.NewGame -> NewGame(app)
                        Screen.CreateChallenge -> CreateChallenge(app)
                        Screen.PastGames -> PastGames(app)
                        Screen.Profile -> UnderBar(haze, blurring, hide) { Profile(app) }
                        Screen.Settings -> UnderBar(haze, blurring, hide) { Settings(app, platform) }
                    }
                }
            }
        )
        NavBar(app, haze, blur, hide, Modifier.align(Alignment.BottomCenter))
    }
}

private fun metadataOf(screen: Screen): Map<String, Any> = when (screen) {
    Screen.SignIn -> mapOf(TOP_LEVEL to true)
    Screen.Games, Screen.Profile, Screen.Settings -> mapOf(TAB to true)
    else -> emptyMap()
}

/**
 * A tab's screen, drawn for the nav bar's glass to blur where it passes under the bar, and whose
 * scrolling tells [hide] when the bar should step aside.
 */
@Composable
private fun UnderBar(haze: HazeState, blur: State<Boolean>, hide: HideOnScroll, content: @Composable () -> Unit) {
    Box(
        Modifier
            .fillMaxSize()
            .nestedScroll(hide.connection)
            .then(if (blur.value) Modifier.hazeSource(haze) else Modifier)
    ) { content() }
}

/**
 * Games, New game, Profile and Settings, while one of the tabs is on top. It slides away under any other
 * screen, which opens full screen, and back when one of them is on top again.
 */
@Composable
private fun NavBar(app: AppController, haze: HazeState, blur: Boolean, hide: HideOnScroll, modifier: Modifier) {
    val tab = app.backStack.tab()
    // Each tab, and each return to one, starts with the bar in view.
    LaunchedEffect(tab) { hide.show() }
    val exploring = rememberTouchExploration()
    // While the bar leaves, it keeps showing the tab it left from.
    var shown by remember { mutableStateOf(Tab.GAMES) }
    if (tab != null) shown = tab
    AnimatedVisibility(
        visible = tab != null,
        modifier = modifier,
        enter =
            fadeIn(MaterialTheme.motionScheme.defaultEffectsSpec()) +
                slideInVertically(MaterialTheme.motionScheme.defaultSpatialSpec()) { it / 2 },
        exit =
            fadeOut(MaterialTheme.motionScheme.fastEffectsSpec()) +
                slideOutVertically(MaterialTheme.motionScheme.fastSpatialSpec()) { it / 2 }
    ) {
        FloatingNavBar(haze, blur, hidden = hide.hidden && !exploring) {
            FloatingNavItem(R.drawable.ic_board, stringResource(R.string.games_title), selected = shown == Tab.GAMES) {
                app.selectTab(Tab.GAMES)
            }
            FloatingNavItem(R.drawable.ic_add_circle, stringResource(R.string.new_game), selected = null) {
                app.show(Screen.NewGame)
            }
            FloatingNavItem(R.drawable.ic_person, stringResource(R.string.open_profile), selected = shown == Tab.PROFILE) {
                app.selectTab(Tab.PROFILE)
            }
            FloatingNavItem(R.drawable.ic_settings, stringResource(R.string.settings_title), selected = shown == Tab.SETTINGS) {
                app.selectTab(Tab.SETTINGS)
            }
        }
    }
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
        askForNotifications = app.askForNotifications,
        bottomSpace = floatingNavBarClearance(),
        actions = object : GamesActions {
            override fun refresh() = app.core.refreshGames()

            override fun openGame(gameId: Long) = app.openGame(gameId)

            override fun pastGames() = app.show(Screen.PastGames)

            override fun withdrawChallenge(challengeId: Long) = app.core.withdrawChallenge(challengeId)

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
        bottomSpace = floatingNavBarClearance(),
        actions = object : ProfileActions {
            override fun send(intent: ProfileIntent) = app.core.profile.send(intent)

            override fun signOut() = app.signOut()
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
    val style by app.settings.boardStyle.collectAsStateWithLifecycle()
    val light by app.settings.lightPalette.collectAsStateWithLifecycle()
    val dark by app.settings.darkPalette.collectAsStateWithLifecycle()
    SettingsScreen(
        state = SettingsState(theme, light, dark, style),
        bottomSpace = floatingNavBarClearance(),
        actions = object : SettingsActions {
            override fun setTheme(choice: ThemeChoice) = app.settings.setTheme(choice)

            override fun setPalette(dark: Boolean, palette: Palette) = app.settings.setPalette(dark, palette)

            override fun setBoardStyle(style: BoardStyle) = app.settings.setBoardStyle(style)

            override fun openNotificationSettings() = platform.openNotificationSettings()
        }
    )
}
