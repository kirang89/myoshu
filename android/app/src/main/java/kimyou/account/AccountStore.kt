package kimyou.account

import android.content.Context
import androidx.core.content.edit

/**
 * What the app keeps about the account: the OGS token pasted in Settings, and my OGS user id,
 * which the background check needs to tell my turns from my opponents'. Private app storage, and
 * backups are off (see AndroidManifest.xml), so the token stays on the device.
 */
class AccountStore(context: Context) {
    private val prefs = context.getSharedPreferences("account", Context.MODE_PRIVATE)

    var token: String
        get() = prefs.getString(TOKEN, "").orEmpty()
        set(value) = prefs.edit { putString(TOKEN, value) }

    /** 0 until the web app has signed in once. */
    var userId: Long
        get() = prefs.getLong(USER_ID, 0L)
        set(value) = prefs.edit { putLong(USER_ID, value) }

    val isSignedIn: Boolean
        get() = token.isNotBlank() && userId != 0L

    private companion object {
        const val TOKEN = "token"
        const val USER_ID = "user_id"
    }
}
