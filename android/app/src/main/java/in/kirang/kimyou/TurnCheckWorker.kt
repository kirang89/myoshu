package `in`.kirang.kimyou

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.TimeUnit

/**
 * Every 15 minutes (Android's shortest period), asks OGS which of my games are waiting on me and
 * notifies about the ones that weren't last time. OGS has no push for other apps, so this is how
 * correspondence turns are noticed while the app is closed. One REST call; the live protocol stays
 * in the web app.
 */
class TurnCheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val prefs = Prefs(applicationContext)
        val me = prefs.userId
        if (prefs.token.isBlank() || me == 0L) return@withContext Result.success()

        val overview = try {
            fetchOverview(prefs.token)
        } catch (e: IOException) {
            Log.w(TAG, "Turn check failed", e)
            return@withContext Result.retry()
        } ?: return@withContext Result.success() // The token was refused; Settings will say so.

        val waiting = waitingOnMe(overview, me)
        val before = prefs.notifiedGames
        for ((gameId, opponent) in waiting) {
            if (gameId !in before) Notifications.yourMove(applicationContext, gameId, opponent)
        }
        for (gameId in before - waiting.keys) {
            Notifications.cancel(applicationContext, gameId)
        }
        prefs.notifiedGames = waiting.keys
        Result.success()
    }

    /** The /ui/overview JSON, or null when OGS refuses the token. */
    private fun fetchOverview(token: String): JSONObject? {
        val connection = URL(OVERVIEW_URL).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = 20_000
            connection.readTimeout = 20_000
            connection.setRequestProperty("Authorization", "Bearer $token")
            connection.setRequestProperty("Accept", "application/json")
            return when (val code = connection.responseCode) {
                HttpURLConnection.HTTP_OK -> JSONObject(connection.inputStream.bufferedReader().use { it.readText() })
                HttpURLConnection.HTTP_UNAUTHORIZED, HttpURLConnection.HTTP_FORBIDDEN -> null
                else -> throw IOException("OGS answered $code")
            }
        } finally {
            connection.disconnect()
        }
    }

    /** Game id to opponent's name, for games in play where it's my move. */
    private fun waitingOnMe(overview: JSONObject, me: Long): Map<Long, String> {
        val games = overview.optJSONArray("active_games") ?: return emptyMap()
        val waiting = mutableMapOf<Long, String>()
        for (i in 0 until games.length()) {
            val game = games.optJSONObject(i) ?: continue
            val json = game.optJSONObject("json")
            val phase = game.optString("phase").ifEmpty { json?.optString("phase").orEmpty() }
            val toMove = game.longOrNull("player_to_move")
                ?: json?.optJSONObject("clock")?.longOrNull("current_player")
                ?: json?.longOrNull("player_to_move")
            if (phase == "play" && toMove == me) {
                val black = game.optJSONObject("black")
                val white = game.optJSONObject("white")
                val opponent = if (black?.optLong("id") == me) white else black
                waiting[game.getLong("id")] = opponent?.optString("username").orEmpty()
            }
        }
        return waiting
    }

    private fun JSONObject.longOrNull(key: String): Long? = if (has(key) && !isNull(key)) optLong(key) else null

    companion object {
        private const val TAG = "Kimyou"
        private const val WORK = "turn-check"
        private const val OVERVIEW_URL = "https://online-go.com/api/v1/ui/overview"

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<TurnCheckWorker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK)
        }
    }
}
