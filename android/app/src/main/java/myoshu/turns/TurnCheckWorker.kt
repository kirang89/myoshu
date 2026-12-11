package myoshu.turns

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
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import myoshu.account.Account
import myoshu.ogs.ActiveGamesResult
import myoshu.ogs.OgsApi

/**
 * Checks my games every 15 minutes (Android's shortest period) and notifies when one becomes my
 * move. OGS has no push notifications for other apps, so this is how turns in correspondence
 * games are noticed while the app is closed.
 */
class TurnCheckWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {

    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val account = Account.get(applicationContext)
        val me = account.user.value ?: return@withContext Result.success()
        val token = account.accessToken() ?: return@withContext Result.success()

        val games = try {
            when (val result = OgsApi.activeGames(token)) {
                is ActiveGamesResult.Games -> result.games

                // The session is over; the app asks the person to sign in again when it opens.
                ActiveGamesResult.TokenRefused -> {
                    account.sessionRefused()
                    return@withContext Result.success()
                }
            }
        } catch (e: IOException) {
            Log.w(TAG, "Turn check failed; WorkManager will try again", e)
            return@withContext Result.retry()
        }

        val notifications = TurnNotifications(applicationContext)
        val changes = TurnTracker.changes(me.id, games, notifications.shownFor)
        changes.newlyMine.forEach { (gameId, opponent) -> notifications.show(gameId, opponent) }
        changes.noLongerMine.forEach(notifications::remove)
        notifications.shownFor = changes.mineNow
        Result.success()
    }

    companion object {
        private const val TAG = "Myoshu"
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
