package myoshu.app

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class TabsTest {
    @Test
    fun `the bar shows on the games list, the profile and settings, with that tab selected`() {
        assertEquals(Tab.GAMES, listOf(Screen.Games).tab())
        assertEquals(Tab.PROFILE, listOf(Screen.Games, Screen.Profile).tab())
        assertEquals(Tab.SETTINGS, listOf(Screen.Games, Screen.Settings).tab())
    }

    @Test
    fun `the bar hides under every other screen`() {
        val others = listOf(Screen.SignIn, Screen.Game(1), Screen.NewGame, Screen.CreateChallenge, Screen.PastGames)
        for (screen in others) assertNull("$screen", listOf(Screen.Games, screen).tab())
        assertNull(emptyList<Screen>().tab())
    }

    @Test
    fun `Profile and Settings go on the games list, so back returns to it`() {
        assertEquals(listOf(Screen.Games, Screen.Profile), listOf(Screen.Games).withTab(Tab.PROFILE))
        assertEquals(listOf(Screen.Games, Screen.Settings), listOf(Screen.Games, Screen.Profile).withTab(Tab.SETTINGS))
    }

    @Test
    fun `switching tabs to and fro never piles screens up`() {
        var stack = listOf<Screen>(Screen.Games)
        repeat(3) {
            stack = stack.withTab(Tab.PROFILE)
            stack = stack.withTab(Tab.GAMES)
        }
        assertEquals(listOf(Screen.Games), stack)
        assertEquals(listOf(Screen.Games, Screen.Profile), listOf(Screen.Games, Screen.Profile).withTab(Tab.PROFILE))
    }

    @Test
    fun `a tab closes what was open over the tabs`() {
        val deep = listOf(Screen.Games, Screen.Profile, Screen.NewGame, Screen.CreateChallenge)
        assertEquals(listOf(Screen.Games), deep.withTab(Tab.GAMES))
        assertEquals(listOf(Screen.Games, Screen.Profile), listOf(Screen.Games, Screen.Game(7)).withTab(Tab.PROFILE))
    }

    @Test
    fun `signed out, tabs change nothing`() {
        assertEquals(listOf(Screen.SignIn), listOf(Screen.SignIn).withTab(Tab.PROFILE))
    }
}
