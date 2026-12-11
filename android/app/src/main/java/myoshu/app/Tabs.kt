package myoshu.app

/**
 * The screens on the nav bar. The bar shows while one of them is on top, with it selected; New game,
 * also on the bar, is an action that opens over them, full screen like a game.
 */
enum class Tab { GAMES, PROFILE, SETTINGS }

/** The tab on top of this back stack, or null when another screen is (and the bar hides). */
fun List<Screen>.tab(): Tab? = when (lastOrNull()) {
    Screen.Games -> Tab.GAMES
    Screen.Profile -> Tab.PROFILE
    Screen.Settings -> Tab.SETTINGS
    else -> null
}

/**
 * This back stack once [tab] is chosen: the games list, the root, alone for Games, with Profile or
 * Settings on it for those. Back from either returns to the games list, as from any tab to the start
 * one, and going to and fro never piles screens up. Signed out (no games list at the root), it stays.
 */
fun List<Screen>.withTab(tab: Tab): List<Screen> {
    if (firstOrNull() != Screen.Games) return this
    return when (tab) {
        Tab.GAMES -> listOf(Screen.Games)
        Tab.PROFILE -> listOf(Screen.Games, Screen.Profile)
        Tab.SETTINGS -> listOf(Screen.Games, Screen.Settings)
    }
}
