package myoshu.ogs

import org.junit.Assert.assertEquals
import org.junit.Test

class SgfFileNameTest {
    @Test
    fun `takes the name OGS gives, decoded`() {
        assertEquals(
            "90000000-304-aguilar-Hikaro_12.sgf",
            sgfFileName("attachment; filename*=UTF-8''90000000-304-aguilar-Hikaro_12.sgf", 90000000)
        )
        assertEquals("7-12-川端-a+b.sgf", sgfFileName("attachment; filename*=UTF-8''7-12-%E5%B7%9D%E7%AB%AF-a+b.sgf", 7))
    }

    @Test
    fun `takes a plain filename too`() {
        assertEquals("game.sgf", sgfFileName("attachment; filename=\"game.sgf\"", 7))
    }

    @Test
    fun `keeps folders out, and falls back to the game's id`() {
        assertEquals("evil.sgf", sgfFileName("attachment; filename*=UTF-8''..%2F..%2Fevil.sgf", 7))
        assertEquals("7.sgf", sgfFileName("attachment; filename*=UTF-8''..", 7))
        assertEquals("7.sgf", sgfFileName(null, 7))
        assertEquals("notes.sgf", sgfFileName("attachment; filename=notes", 7))
    }
}
