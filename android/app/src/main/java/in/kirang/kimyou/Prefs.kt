package `in`.kirang.kimyou

import android.content.Context
import androidx.core.content.edit

/**
 * What the app keeps: the OGS token pasted in Settings, my OGS user id (for the background check),
 * and which games have a "your move" notification up. Private app storage; backups are off.
 */
class Prefs(context: Context) {
    private val prefs = context.getSharedPreferences("kimyou", Context.MODE_PRIVATE)

    var token: String
        get() = prefs.getString(TOKEN, "") ?: ""
        set(value) = prefs.edit { putString(TOKEN, value) }

    var userId: Long
        get() = prefs.getLong(USER_ID, 0L)
        set(value) = prefs.edit { putLong(USER_ID, value) }

    var notifiedGames: Set<Long>
        get() = prefs.getStringSet(NOTIFIED, emptySet()).orEmpty().mapNotNull { it.toLongOrNull() }.toSet()
        set(value) = prefs.edit { putStringSet(NOTIFIED, value.map { it.toString() }.toSet()) }

    private companion object {
        const val TOKEN = "token"
        const val USER_ID = "user_id"
        const val NOTIFIED = "notified_games"
    }
}
