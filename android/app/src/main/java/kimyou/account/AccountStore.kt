package kimyou.account

import android.content.Context
import androidx.core.content.edit
import kimyou.ogs.OgsServer

/**
 * What the app keeps about the account, in private app storage (backups are off, so it stays on
 * the device): the tokens, who they belong to, and a sign-in in progress.
 */
internal class AccountStore(context: Context) {
    private val prefs = context.getSharedPreferences(OgsServer.prefsFor(context, "account"), Context.MODE_PRIVATE)

    var tokens: Tokens?
        get() {
            val access = prefs.getString(ACCESS, null) ?: return null
            val refresh = prefs.getString(REFRESH, null) ?: return null
            return Tokens(access, refresh, prefs.getLong(ISSUED_AT, 0L), prefs.getLong(EXPIRES_AT, 0L))
        }
        set(value) = prefs.edit {
            if (value == null) {
                remove(ACCESS).remove(REFRESH).remove(ISSUED_AT).remove(EXPIRES_AT)
            } else {
                putString(ACCESS, value.access).putString(REFRESH, value.refresh)
                putLong(ISSUED_AT, value.issuedAt).putLong(EXPIRES_AT, value.expiresAt)
            }
        }

    var user: SignedInUser?
        get() {
            val id = prefs.getLong(USER_ID, 0L).takeIf { it != 0L } ?: return null
            return SignedInUser(id, prefs.getString(USER_NAME, "").orEmpty())
        }
        set(value) = prefs.edit {
            if (value == null) remove(USER_ID).remove(USER_NAME) else putLong(USER_ID, value.id).putString(USER_NAME, value.name)
        }

    /**
     * The verifier and state of a sign-in waiting for OGS to redirect back. Kept here, not in
     * memory, because Android may stop the app while the person is in the browser.
     */
    var pendingSignIn: PendingSignIn?
        get() {
            val verifier = prefs.getString(PENDING_VERIFIER, null) ?: return null
            val state = prefs.getString(PENDING_STATE, null) ?: return null
            return PendingSignIn(verifier, state)
        }
        set(value) = prefs.edit {
            if (value == null) {
                remove(PENDING_VERIFIER).remove(PENDING_STATE)
            } else {
                putString(PENDING_VERIFIER, value.verifier).putString(PENDING_STATE, value.state)
            }
        }

    fun clear() = prefs.edit { clear() }

    private companion object {
        const val ACCESS = "access_token"
        const val REFRESH = "refresh_token"
        const val ISSUED_AT = "issued_at"
        const val EXPIRES_AT = "expires_at"
        const val USER_ID = "user_id"
        const val USER_NAME = "user_name"
        const val PENDING_VERIFIER = "pending_verifier"
        const val PENDING_STATE = "pending_state"
    }
}

internal data class PendingSignIn(val verifier: String, val state: String)
