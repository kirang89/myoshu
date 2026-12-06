package `in`.kirang.kimyou

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat

/** "Your move" notifications, one per game, with the game id as the notification id. */
object Notifications {
    private const val CHANNEL = "your-move"

    fun createChannel(context: Context) {
        val channel = NotificationChannel(
            CHANNEL,
            context.getString(R.string.channel_your_move),
            NotificationManager.IMPORTANCE_DEFAULT,
        ).apply { description = context.getString(R.string.channel_your_move_description) }
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    fun yourMove(context: Context, gameId: Long, opponent: String) {
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) ==
            PackageManager.PERMISSION_GRANTED
        if (!granted) return

        val open = Intent(context, MainActivity::class.java)
            .putExtra(MainActivity.EXTRA_GAME_ID, gameId)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        val tap = PendingIntent.getActivity(
            context,
            gameId.toInt(),
            open,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stone)
            .setContentTitle(context.getString(R.string.notification_your_move))
            .setContentText(context.getString(R.string.notification_against, opponent))
            .setContentIntent(tap)
            .setAutoCancel(true)
            .build()
        NotificationManagerCompat.from(context).notify(gameId.toInt(), notification)
    }

    fun cancel(context: Context, gameId: Long) {
        NotificationManagerCompat.from(context).cancel(gameId.toInt())
    }
}
