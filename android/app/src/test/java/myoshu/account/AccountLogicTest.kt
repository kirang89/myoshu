package myoshu.account

import myoshu.ogs.OgsUser
import myoshu.ogs.parseUser
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class AccountLogicTest {
    @Test
    fun `the PKCE challenge matches RFC 7636's example`() {
        assertEquals("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM", Pkce.challengeOf("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"))
    }

    @Test
    fun `verifiers are 43 URL-safe characters and never repeat`() {
        val verifier = Pkce.newVerifier()
        assertEquals(43, verifier.length)
        assertTrue(verifier.all { it.isLetterOrDigit() || it == '-' || it == '_' })
        assertNotEquals(verifier, Pkce.newVerifier())
    }

    @Test
    fun `the sign-in redirect is recognised as the App Link or passed on to the app's scheme`() {
        assertTrue(OgsOAuth.isRedirect("https", "myoshu.kirang.in", "/oauth"))
        assertTrue(OgsOAuth.isRedirect("in.kirang.myoshu", null, "/oauth"))
        assertFalse(OgsOAuth.isRedirect("http", "myoshu.kirang.in", "/oauth"))
        assertFalse(OgsOAuth.isRedirect("https", "evil.example", "/oauth"))
        assertFalse(OgsOAuth.isRedirect("https", "myoshu.kirang.in", "/other"))
        assertFalse(OgsOAuth.isRedirect(null, null, null))
        assertEquals("https://myoshu.kirang.in/oauth", OgsOAuth.REDIRECT_URI)
    }

    @Test
    fun `tokens are renewed once half their life has gone`() {
        val day = 24 * 60 * 60 * 1000L
        val tokens = Tokens("a", "r", issuedAt = 0, expiresAt = 30 * day)
        assertFalse(tokens.needsRefresh(now = 14 * day))
        assertTrue(tokens.needsRefresh(now = 15 * day))
        assertFalse(tokens.isExpired(now = 29 * day))
        assertTrue(tokens.isExpired(now = 30 * day))
    }

    @Test
    fun `the token endpoint's answer becomes tokens, timed from now`() {
        val json = JSONObject("""{"access_token": "a", "refresh_token": "r", "expires_in": 3600, "token_type": "Bearer"}""")
        assertEquals(Tokens("a", "r", issuedAt = 1000, expiresAt = 1000 + 3_600_000), Tokens.fromResponse(json, now = 1000))
    }

    @Test
    fun `an answer without a refresh token isn't taken`() {
        assertNull(Tokens.fromResponse(JSONObject("""{"access_token": "a", "expires_in": 3600}"""), now = 0))
    }

    @Test
    fun `a guest is not a signed-in user`() {
        assertEquals(OgsUser(7, "kiran"), parseUser(JSONObject("""{"user": {"id": 7, "username": "kiran", "anonymous": false}}""")))
        assertNull(parseUser(JSONObject("""{"user": {"id": 0, "username": "Guest", "anonymous": true}}""")))
        assertNull(parseUser(JSONObject("{}")))
    }
}
