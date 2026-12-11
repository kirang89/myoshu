package myoshu.account

import org.json.JSONObject

/** An OGS access token and what renews it. Times are milliseconds since the epoch. */
internal data class Tokens(val access: String, val refresh: String, val issuedAt: Long, val expiresAt: Long) {
    /**
     * Renewed once half its life has gone. OGS's tokens last 30 days, and so do refresh tokens, so
     * renewing at the halfway point keeps the refresh token usable while the app is in use.
     */
    fun needsRefresh(now: Long): Boolean = now >= issuedAt + (expiresAt - issuedAt) / 2

    fun isExpired(now: Long): Boolean = now >= expiresAt

    companion object {
        /** The token endpoint's answer. Null when it's missing the access or refresh token. */
        fun fromResponse(json: JSONObject, now: Long): Tokens? {
            val access = json.optString("access_token")
            val refresh = json.optString("refresh_token")
            if (access.isEmpty() || refresh.isEmpty()) return null
            val lifetimeSeconds = json.optLong("expires_in", DEFAULT_LIFETIME_SECONDS).takeIf { it > 0 } ?: DEFAULT_LIFETIME_SECONDS
            return Tokens(access, refresh, issuedAt = now, expiresAt = now + lifetimeSeconds * 1000)
        }

        /** OGS's documented lifetime, for an answer that leaves expires_in out. */
        private const val DEFAULT_LIFETIME_SECONDS = 30L * 24 * 60 * 60
    }
}
