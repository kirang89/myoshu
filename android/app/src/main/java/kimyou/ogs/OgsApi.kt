package kimyou.ogs

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/** What asking OGS for my games can come to. A network failure throws IOException instead. */
sealed interface ActiveGamesResult {
    data class Games(val games: List<ActiveGame>) : ActiveGamesResult

    /** OGS refused the token; the person has to sign in again. */
    data object TokenRefused : ActiveGamesResult
}

/** An OGS player, as OGS's config describes the signed-in one. */
data class OgsUser(val id: Long, val username: String)

/**
 * The REST calls the Android side makes: who a token belongs to (when signing in), and my active
 * games (the background turn check). Everything else, the live socket included, is the core's
 * (core/src/ogs/), so the protocol lives in one place.
 */
object OgsApi {
    private const val BASE = "https://online-go.com/api/v1"
    private const val TIMEOUT_MS = 20_000

    @Throws(IOException::class)
    fun activeGames(token: String): ActiveGamesResult = when (val answer = get("/ui/overview", token)) {
        null -> ActiveGamesResult.TokenRefused
        else -> ActiveGamesResult.Games(parseActiveGames(answer))
    }

    /** Who the token belongs to, or null if OGS refused it or took it for a guest. */
    @Throws(IOException::class)
    fun me(token: String): OgsUser? = get("/ui/config", token)?.let(::parseUser)

    /** The answer, or null when OGS refused the token. */
    private fun get(path: String, token: String): JSONObject? {
        val connection = URL("$BASE$path").openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.setRequestProperty("Authorization", "Bearer $token")
            connection.setRequestProperty("Accept", "application/json")
            return when (val status = connection.responseCode) {
                HttpURLConnection.HTTP_OK -> JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                HttpURLConnection.HTTP_UNAUTHORIZED, HttpURLConnection.HTTP_FORBIDDEN -> null
                else -> throw IOException("OGS answered $status for $path")
            }
        } finally {
            connection.disconnect()
        }
    }
}

/**
 * The user in /api/v1/ui/config. OGS answers an unknown token with a guest rather than an error,
 * so a guest (anonymous, or no id) counts as refused.
 */
fun parseUser(config: JSONObject): OgsUser? {
    val user = config.optJSONObject("user")
    val id = user?.optLong("id", 0L) ?: 0L
    val guest = user == null || user.optBoolean("anonymous", false) || id <= 0L
    return if (guest) null else OgsUser(id, user.optString("username"))
}
