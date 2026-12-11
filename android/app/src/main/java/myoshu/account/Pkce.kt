package myoshu.account

import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64

/**
 * Proof Key for Code Exchange (RFC 7636): the app proves at the token endpoint that it's the one
 * that started the sign-in, which is what keeps a public client (no secret) safe.
 */
internal object Pkce {
    private const val VERIFIER_BYTES = 32
    private const val STATE_BYTES = 16
    private val random = SecureRandom()

    /** A fresh code verifier: 32 random bytes, base64url, 43 characters. */
    fun newVerifier(): String = randomToken(VERIFIER_BYTES)

    /** A fresh value for OAuth's state parameter, checked when the redirect comes back. */
    fun newState(): String = randomToken(STATE_BYTES)

    /** The S256 challenge for a verifier. */
    fun challengeOf(verifier: String): String =
        base64Url(MessageDigest.getInstance("SHA-256").digest(verifier.toByteArray(Charsets.US_ASCII)))

    private fun randomToken(bytes: Int): String = base64Url(ByteArray(bytes).also(random::nextBytes))

    private fun base64Url(bytes: ByteArray): String = Base64.getUrlEncoder().withoutPadding().encodeToString(bytes)
}
