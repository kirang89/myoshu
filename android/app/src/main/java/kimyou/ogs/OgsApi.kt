package kimyou.ogs

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLDecoder
import org.json.JSONObject

/** What asking OGS for my games can come to. A network failure throws IOException instead. */
sealed interface ActiveGamesResult {
    data class Games(val games: List<ActiveGame>) : ActiveGamesResult

    /** OGS refused the token; the person has to sign in again. */
    data object TokenRefused : ActiveGamesResult
}

/** What asking OGS for a game's SGF can come to. A network failure throws IOException instead. */
sealed interface SgfResult {
    /** The SGF, and the file name OGS gives it. */
    data class Sgf(val fileName: String, val text: String) : SgfResult

    /** OGS wouldn't send it: the game is gone, or private to others. */
    data object Refused : SgfResult
}

/** An OGS player, as OGS's config describes the signed-in one. */
data class OgsUser(val id: Long, val username: String)

/**
 * The REST calls the Android side makes: who a token belongs to (when signing in), my active games
 * (the background turn check), and a game's SGF (to download it). Everything else, the live socket
 * included, is the core's (core/src/ogs/), so the protocol lives in one place.
 */
object OgsApi {
    private const val TIMEOUT_MS = 20_000

    @Throws(IOException::class)
    fun activeGames(token: String): ActiveGamesResult = when (val answer = get("/ui/overview", token)) {
        null -> ActiveGamesResult.TokenRefused
        else -> ActiveGamesResult.Games(parseActiveGames(answer))
    }

    /** Who the token belongs to, or null if OGS refused it or took it for a guest. */
    @Throws(IOException::class)
    fun me(token: String): OgsUser? = get("/ui/config", token)?.let(::parseUser)

    /**
     * A game's SGF. Finished public games need no token; the token is sent anyway, for private
     * ones.
     */
    @Throws(IOException::class)
    fun sgf(gameId: Long, token: String?): SgfResult {
        val path = "/games/$gameId/sgf"
        val connection = URL("${OgsServer.current}/api/v1$path").openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            token?.let { connection.setRequestProperty("Authorization", "Bearer $it") }
            connection.setRequestProperty("Accept", SGF_TYPE)
            return when (val status = connection.responseCode) {
                HttpURLConnection.HTTP_OK -> SgfResult.Sgf(
                    sgfFileName(connection.getHeaderField("Content-Disposition"), gameId),
                    connection.inputStream.bufferedReader(Charsets.UTF_8).use { it.readText() }
                )

                HttpURLConnection.HTTP_UNAUTHORIZED, HttpURLConnection.HTTP_FORBIDDEN, HttpURLConnection.HTTP_NOT_FOUND ->
                    SgfResult.Refused

                else -> throw IOException("OGS answered $status for $path")
            }
        } finally {
            connection.disconnect()
        }
    }

    const val SGF_TYPE = "application/x-go-sgf"

    /** The answer, or null when OGS refused the token. */
    private fun get(path: String, token: String): JSONObject? {
        val connection = URL("${OgsServer.current}/api/v1$path").openConnection() as HttpURLConnection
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

/**
 * The file name in OGS's Content-Disposition (`filename*=UTF-8''92000000-304-white-black.sgf`, or a
 * plain `filename="…"`), kept to a name with no folders in it. Without one, the game's id.
 */
fun sgfFileName(contentDisposition: String?, gameId: Long): String {
    val header = contentDisposition.orEmpty()
    val encoded = Regex("""filename\*=UTF-8''([^;]+)""", RegexOption.IGNORE_CASE).find(header)?.groupValues?.get(1)
    val plain = Regex("""filename="?([^";]+)"?""", RegexOption.IGNORE_CASE).find(header)?.groupValues?.get(1)
    val name = (encoded?.let { URLDecoder.decode(it.replace("+", "%2B"), "UTF-8") } ?: plain)
        ?.substringAfterLast('/')
        ?.substringAfterLast('\\')
        ?.trim()
        ?.takeUnless { it.isEmpty() || it.startsWith('.') }
    return when {
        name == null -> "$gameId.sgf"
        name.endsWith(".sgf", ignoreCase = true) -> name
        else -> "$name.sgf"
    }
}
