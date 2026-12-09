package kimyou.account

import android.net.Uri
import androidx.core.net.toUri
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import kimyou.ogs.OgsServer
import org.json.JSONObject

/** OGS turned down a grant: the code, verifier or refresh token is no good, so the person signs in again. */
internal class GrantRefusedException(message: String) : Exception(message)

/**
 * OGS's OAuth endpoints, for a public client: authorization code with PKCE, refresh, revoke.
 * Network failures throw IOException; a refused grant throws GrantRefusedException.
 */
internal class OgsOAuth(private val clientId: String, private val server: String = OgsServer.OGS) {

    fun authorizeUrl(challenge: String, state: String): Uri = "$server/oauth2/authorize/".toUri().buildUpon()
        .appendQueryParameter("response_type", "code")
        .appendQueryParameter("client_id", clientId)
        .appendQueryParameter("redirect_uri", REDIRECT_URI)
        .appendQueryParameter("scope", "read write")
        .appendQueryParameter("code_challenge", challenge)
        .appendQueryParameter("code_challenge_method", "S256")
        .appendQueryParameter("state", state)
        .build()

    fun exchange(code: String, verifier: String, now: Long): Tokens = tokens(
        now,
        "grant_type" to "authorization_code",
        "code" to code,
        "redirect_uri" to REDIRECT_URI,
        "client_id" to clientId,
        "code_verifier" to verifier
    )

    fun refresh(refreshToken: String, now: Long): Tokens = tokens(
        now,
        "grant_type" to "refresh_token",
        "refresh_token" to refreshToken,
        "client_id" to clientId
    )

    /** Best effort: signing out goes ahead locally even if OGS can't be told. */
    fun revoke(token: String) {
        runCatching { post("/oauth2/revoke_token/", "token" to token, "client_id" to clientId) }
    }

    private fun tokens(now: Long, vararg form: Pair<String, String>): Tokens {
        val (status, body) = post("/oauth2/token/", *form)
        val json = runCatching { JSONObject(body) }.getOrNull()
        // OAuth reports a bad grant as 400 (invalid_grant) or 401 (invalid_client).
        if (status == HttpURLConnection.HTTP_BAD_REQUEST || status == HttpURLConnection.HTTP_UNAUTHORIZED) {
            throw GrantRefusedException(json?.optString("error_description")?.ifEmpty { null } ?: json?.optString("error") ?: "refused")
        }
        if (status != HttpURLConnection.HTTP_OK) throw IOException("OGS answered $status")
        return json?.let { Tokens.fromResponse(it, now) } ?: throw IOException("OGS's answer had no tokens")
    }

    private fun post(path: String, vararg form: Pair<String, String>): Pair<Int, String> {
        val connection = URL("$server$path").openConnection() as HttpURLConnection
        try {
            connection.requestMethod = "POST"
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.doOutput = true
            connection.setRequestProperty("Content-Type", "application/x-www-form-urlencoded")
            connection.setRequestProperty("Accept", "application/json")
            val body = form.joinToString("&") { (name, value) -> "${encode(name)}=${encode(value)}" }
            connection.outputStream.use { it.write(body.toByteArray()) }
            val status = connection.responseCode
            val stream = if (status < HttpURLConnection.HTTP_BAD_REQUEST) connection.inputStream else connection.errorStream
            return status to (stream?.bufferedReader()?.use { it.readText() }.orEmpty())
        } finally {
            connection.disconnect()
        }
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    companion object {
        /**
         * Where OGS sends the browser after sign-in, registered with the OAuth application on OGS (it
         * must match exactly). OGS takes only https, so it's an App Link: the site (oauth/ in the
         * repo) says the app may open it, and the Auth Tab hands the redirect straight back.
         */
        const val REDIRECT_HOST = "kimyou.kirang.in"
        const val REDIRECT_PATH = "/oauth"
        const val REDIRECT_URI = "https://$REDIRECT_HOST$REDIRECT_PATH"

        /**
         * The app's own scheme, also its id so no other app claims it. The page at REDIRECT_URI
         * passes the redirect on to in.kirang.kimyou:/oauth when the app didn't catch it first.
         */
        const val APP_SCHEME = "in.kirang.kimyou"

        /** Whether a link the app was opened with is OGS's sign-in redirect, direct or passed on by the page. */
        fun isRedirect(scheme: String?, host: String?, path: String?): Boolean = path == REDIRECT_PATH &&
            ((scheme == "https" && host == REDIRECT_HOST) || scheme == APP_SCHEME)

        private const val TIMEOUT_MS = 20_000
    }
}
