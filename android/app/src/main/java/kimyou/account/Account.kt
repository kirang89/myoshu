package kimyou.account

import android.content.Context
import android.net.Uri
import java.io.IOException
import kimyou.BuildConfig
import kimyou.ogs.OgsApi
import kimyou.ogs.OgsServer
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext

/** Who is signed in. */
data class SignedInUser(val id: Long, val name: String)

/** How a sign-in ended. */
sealed interface SignInOutcome {
    data class SignedIn(val user: SignedInUser) : SignInOutcome

    /** The person closed the browser or declined; nothing to say. */
    data object Cancelled : SignInOutcome

    data class Failed(val reason: String) : SignInOutcome
}

/**
 * The OGS account on this device. It hides OAuth: the browser sign-in with PKCE, keeping the
 * tokens, renewing them before they run out, and revoking them on sign-out. Everyone else asks
 * for accessToken() and watches user.
 *
 * One per process (Account.get), because the app and the background turn check both renew
 * tokens, and OGS replaces the refresh token on each renewal: two renewals at once would sign the
 * person out.
 */
class Account private constructor(context: Context) {
    private val store = AccountStore(context)
    private val oauth = OgsOAuth(BuildConfig.OGS_CLIENT_ID, OgsServer.url(context))
    private val renewal = Mutex()
    private val signedIn = MutableStateFlow(store.user.takeIf { store.tokens != null })

    /** Who is signed in, or null. */
    val user: StateFlow<SignedInUser?> = signedIn.asStateFlow()

    /**
     * Whether the in-app sign-in works. Not yet: OGS accepts only https redirects (or http to the
     * same computer), so Kimyou's needs an App Link first. Until then, debug builds get their
     * tokens from `just login` on a computer (signInWithTokens).
     */
    val canSignIn: Boolean get() = false

    /** Starts a sign-in: the page to open in the browser. finishSignIn takes what it redirects to. */
    fun beginSignIn(): Uri {
        val pending = PendingSignIn(Pkce.newVerifier(), Pkce.newState())
        store.pendingSignIn = pending
        return oauth.authorizeUrl(Pkce.challengeOf(pending.verifier), pending.state)
    }

    /** Takes OGS's redirect (null if the browser was closed) and, if it carries a code, signs in. */
    suspend fun finishSignIn(redirect: Uri?): SignInOutcome = withContext(Dispatchers.IO) {
        val pending = store.pendingSignIn
        store.pendingSignIn = null
        val code = redirect?.getQueryParameter("code")
        val error = redirect?.getQueryParameter("error")
        when {
            redirect == null || error == "access_denied" -> SignInOutcome.Cancelled

            pending == null || redirect.getQueryParameter(
                "state"
            ) != pending.state -> SignInOutcome.Failed("That sign-in didn't start here. Try again.")

            error != null || code == null -> SignInOutcome.Failed("OGS didn't sign you in ($error). Try again.")

            else -> exchange(code, pending.verifier)
        }
    }

    /** Debug builds: tokens from a sign-in done elsewhere (`just login` on a computer). */
    suspend fun signInWithTokens(access: String, refresh: String, expiresInSeconds: Long): SignInOutcome = withContext(Dispatchers.IO) {
        val now = System.currentTimeMillis()
        renewal.withLock {
            try {
                adopt(Tokens(access, refresh, issuedAt = now, expiresAt = now + expiresInSeconds * MILLIS_PER_SECOND))
            } catch (expected: IOException) {
                SignInOutcome.Failed("Couldn't reach OGS. Check the connection and try again.")
            }
        }
    }

    private suspend fun exchange(code: String, verifier: String): SignInOutcome = renewal.withLock {
        try {
            adopt(oauth.exchange(code, verifier, System.currentTimeMillis()))
        } catch (expected: GrantRefusedException) {
            SignInOutcome.Failed("OGS refused the sign-in: ${expected.message}")
        } catch (expected: IOException) {
            SignInOutcome.Failed("Couldn't reach OGS. Check the connection and try again.")
        }
    }

    /** Keeps the tokens if OGS says whose they are. Called holding [renewal]. */
    private fun adopt(tokens: Tokens): SignInOutcome {
        val me = OgsApi.me(tokens.access) ?: return SignInOutcome.Failed("OGS treated the sign-in as a guest. Try again.")
        val user = SignedInUser(me.id, me.username)
        store.tokens = tokens
        store.user = user
        signedIn.value = user
        return SignInOutcome.SignedIn(user)
    }

    /**
     * A token to call OGS with, renewed first if it's past half its life. Null when nobody is
     * signed in, or the session ended (the person has to sign in again). Offline, an unexpired
     * token is returned as it is.
     */
    suspend fun accessToken(): String? = withContext(Dispatchers.IO) {
        renewal.withLock {
            val tokens = store.tokens ?: return@withLock null
            val now = System.currentTimeMillis()
            if (!tokens.needsRefresh(now)) return@withLock tokens.access
            try {
                oauth.refresh(tokens.refresh, now).also { store.tokens = it }.access
            } catch (expected: GrantRefusedException) {
                endSession()
                null
            } catch (expected: IOException) {
                tokens.access.takeUnless { tokens.isExpired(now) }
            }
        }
    }

    /** accessToken() for callers that can't suspend: the WebView's bridge, which has its own thread. */
    fun accessTokenBlocking(): String = runBlocking { accessToken() }.orEmpty()

    /** OGS refused a token it should have taken (revoked from OGS's settings): the session is over. */
    fun sessionRefused() {
        endSession()
    }

    /** Revokes the tokens with OGS (if it can be reached) and forgets them. */
    suspend fun signOut() = withContext(Dispatchers.IO) {
        renewal.withLock {
            store.tokens?.let { oauth.revoke(it.refresh) }
            endSession()
        }
    }

    private fun endSession() {
        store.clear()
        signedIn.value = null
    }

    companion object {
        private const val MILLIS_PER_SECOND = 1000L

        @Volatile private var instance: Account? = null

        fun get(context: Context): Account = instance ?: synchronized(this) {
            instance ?: Account(context.applicationContext).also { instance = it }
        }
    }
}
