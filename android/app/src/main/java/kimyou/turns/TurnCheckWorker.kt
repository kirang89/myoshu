package kimyou.turns

import android.content.Context
import android.util.Log
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import java.io.IOException
import java.util.concurrent.TimeUnit
import kimyou.account.AccountStore
import kimyou.ogs.ActiveGamesResult
import kimyou.ogs.OgsApi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Checks my games every 15 minutes (Android's shortest period) and notifies when one becomes my
 * move. OGS has no push notifications for other apps, so this is how turns in correspondence
 * games are noticed while the app is closed.
 */
class TurnCheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val account = AccountStore(applicationContext)
        if (!account.isSignedIn) return@withContext Result.success()

        val games = try {
            when (val result = OgsApi.activeGames(account.token)) {
                is ActiveGamesResult.Games -> result.games

                // Nothing to do until a new token is pasted; the web app says so when opened.
                ActiveGamesResult.TokenRefused -> return@withContext Result.success()
            }
        } catch (e: IOException) {
            Log.w(TAG, "Turn check failed; WorkManager will try again", e)
            return@withContext Result.retry()
        }

        val notifications = TurnNotifications(applicationContext)
        val changes = TurnTracker.changes(account.userId, games, notifications.shownFor)
        changes.newlyMine.forEach { (gameId, opponent) -> notifications.show(gameId, opponent) }
        changes.noLongerMine.forEach(notifications::remove)
        notifications.shownFor = changes.mineNow
        Result.success()
    }

    companion object {
        private const val TAG = "Kimyou"
        private const val WORK_NAME = "turn-check"
        private const val PERIOD_MINUTES = 15L

        fun schedule(context: Context) {
            val request = PeriodicWorkRequestBuilder<TurnCheckWorker>(PERIOD_MINUTES, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(WORK_NAME, ExistingPeriodicWorkPolicy.KEEP, request)
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
        }
    }
}
