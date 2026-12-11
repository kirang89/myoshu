package myoshu.turns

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
import myoshu.R
import myoshu.ogs.OgsServer

/**
 * "Your move" notifications, one per game, and the set of games that have one up (kept so the
 * next check knows what's new). Tapping one opens the app at that game: the app's launch intent
 * carries [EXTRA_GAME_ID], so this package needn't know the app's activity.
 */
class TurnNotifications(private val context: Context) {
    private val prefs = context.getSharedPreferences(OgsServer.prefsFor(context, "turns"), Context.MODE_PRIVATE)

    var shownFor: Set<Long>
        get() = prefs.getStringSet(SHOWN, emptySet()).orEmpty().mapNotNull { it.toLongOrNull() }.toSet()
        set(value) = prefs.edit { putStringSet(SHOWN, value.map { it.toString() }.toSet()) }

    /** Whether the person lets the app notify (the permission exists from Android 13; before that it's on unless turned off). */
    val allowed: Boolean
        get() = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

    fun createChannel() {
        val channel = NotificationChannel(CHANNEL, context.getString(R.string.channel_your_move), NotificationManager.IMPORTANCE_DEFAULT)
        channel.description = context.getString(R.string.channel_your_move_description)
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    fun show(gameId: Long, opponent: String) {
        // Checked here, not through `allowed`, so Android Lint can see it.
        val permitted = Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
        if (!permitted) return
        val notification = NotificationCompat.Builder(context, CHANNEL)
            .setSmallIcon(R.drawable.ic_stone)
            .setColor(context.getColor(R.color.notification))
            .setCategory(NotificationCompat.CATEGORY_EVENT)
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

    /** After signing out: none of these games are the person's any more. */
    fun removeAll() {
        shownFor.forEach(::remove)
        shownFor = emptySet()
    }

    private fun openGame(gameId: Long): PendingIntent {
        val intent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?.putExtra(EXTRA_GAME_ID, gameId)
            ?: Intent()
        return PendingIntent.getActivity(context, gameId.toInt(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }

    companion object {
        /** The game a tapped notification is about, on the intent that opens the app. */
        const val EXTRA_GAME_ID = "myoshu.game_id"

        private const val CHANNEL = "your-move"
        private const val SHOWN = "shown_for"
    }
}
