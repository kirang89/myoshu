package kimyou.ogs

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import org.json.JSONObject

/** What asking OGS for my games can come to. A network failure throws IOException instead. */
sealed interface ActiveGamesResult {
    data class Games(val games: List<ActiveGame>) : ActiveGamesResult

    /** OGS refused the token; the person has to paste a new one. */
    data object TokenRefused : ActiveGamesResult
}

/**
 * The one OGS call the Android side makes. Everything else, the live socket included, is the
 * web app's (core/src/ogs/), so the protocol lives in one place.
 */
object OgsApi {
    private const val OVERVIEW_URL = "https://online-go.com/api/v1/ui/overview"
    private const val TIMEOUT_MS = 20_000

    @Throws(IOException::class)
    fun activeGames(token: String): ActiveGamesResult {
        val connection = URL(OVERVIEW_URL).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            connection.setRequestProperty("Authorization", "Bearer $token")
            connection.setRequestProperty("Accept", "application/json")
            return when (val status = connection.responseCode) {
                HttpURLConnection.HTTP_OK -> {
                    val body = connection.inputStream.bufferedReader().use { it.readText() }
                    ActiveGamesResult.Games(parseActiveGames(JSONObject(body)))
                }

                HttpURLConnection.HTTP_UNAUTHORIZED, HttpURLConnection.HTTP_FORBIDDEN -> ActiveGamesResult.TokenRefused

                else -> throw IOException("OGS answered $status")
            }
        } finally {
            connection.disconnect()
        }
    }
}
