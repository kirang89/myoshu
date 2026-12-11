package myoshu.ogs

import android.content.Context
import androidx.core.content.edit
import myoshu.BuildConfig

/**
 * Where OGS is: online-go.com, or (debug builds only) the fake OGS that tools/fake-ogs.ts runs on
 * the computer, which `just device fake` points the app at. The choice is read once per process,
 * so the app, the core and the background turn check all talk to the same server; switching
 * restarts the app (MainActivity).
 *
 * The fake has its own sign-in and its own copies of what the app remembers about the account
 * (prefs), so pointing at it never touches the real OGS session.
 */
object OgsServer {
    const val OGS = "https://online-go.com"

    @Volatile private var chosen: String? = null

    /** OGS's address, without a trailing slash. Release builds always use OGS. */
    fun url(context: Context): String = chosen ?: load(context).also { chosen = it }

    /** The address as last read; [url] must have been called first (Account.get does). */
    val current: String get() = chosen ?: error("OgsServer.url(context) hasn't been read yet")

    val isFake: Boolean get() = current != OGS

    /**
     * The name of a SharedPreferences file that belongs to one server's account: [name] for OGS,
     * and a separate file for the fake, so the two sign-ins don't mix.
     */
    fun prefsFor(context: Context, name: String): String = if (url(context) != OGS) "$name-fake" else name

    /**
     * Debug builds: points the app at [url] (an http(s) address, or "ogs" for OGS itself). True if
     * this process already uses another server, so the caller must restart the app for it.
     */
    fun choose(context: Context, url: String): Boolean {
        val next = if (url.equals("ogs", ignoreCase = true) || url.isBlank()) OGS else url.trimEnd('/')
        if (BuildConfig.DEBUG && next != load(context)) {
            prefs(context).edit(commit = true) { if (next == OGS) remove(KEY) else putString(KEY, next) }
        }
        return BuildConfig.DEBUG && chosen != null && chosen != next
    }

    private fun load(context: Context): String = if (BuildConfig.DEBUG) prefs(context).getString(KEY, null) ?: OGS else OGS

    private fun prefs(context: Context) = context.getSharedPreferences("server", Context.MODE_PRIVATE)

    private const val KEY = "url"
}
