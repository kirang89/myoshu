package kimyou.turns

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import androidx.core.content.edit
import kimyou.MainActivity
import kimyou.R

/**
 * "Your move" notifications, one per game, and the set of games that have one up (kept so the
 * next check knows what's new).
 */
class TurnNotifications(private val context: Context) {
    private val prefs = context.getSharedPreferences("turns", Context.MODE_PRIVATE)

    var shownFor: Set<Long>
        get() = prefs.getStringSet(SHOWN, emptySet()).orEmpty().mapNotNull { it.toLongOrNull() }.toSet()
        set(value) = prefs.edit { putStringSet(SHOWN, value.map { it.toString() }.toSet()) }

    fun createChannel() {
        val channel = NotificationChannel(CHANNEL, context.getString(R.string.channel_your_move), NotificationManager.IMPORTANCE_DEFAULT)
        channel.description = context.getString(R.string.channel_your_move_description)
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    fun show(gameId: Long, opponent: String) {
        // The permission exists from Android 13; before that, notifications are allowed unless turned off.
        val allowed = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (!allowed) return

        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stone)
            .setContentTitle(context.getString(R.string.notification_your_move))
            .setContentText(context.getString(R.string.notification_against, opponent))
            .setContentIntent(openGame(gameId))
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(context).notify(gameId.toInt(), notification)
    }

    fun remove(gameId: Long) {
        NotificationManagerCompat.from(context).cancel(gameId.toInt())
    }

    private fun openGame(gameId: Long): PendingIntent {
        val intent = MainActivity.openGameIntent(context, gameId)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        return PendingIntent.getActivity(context, gameId.toInt(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    private companion object {
        const val CHANNEL = "your-move"
        const val SHOWN = "shown_for"
    }
}
