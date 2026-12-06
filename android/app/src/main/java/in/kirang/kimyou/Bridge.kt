package `in`.kirang.kimyou

import android.content.Context
import android.webkit.JavascriptInterface

/**
 * window.KimyouNative in the web app (web/src/native.ts). Every page in the WebView can call it,
 * which is why MainActivity only lets the app's own assets load there.
 */
class Bridge(private val context: Context) {
    private val prefs = Prefs(context)

    @JavascriptInterface
    fun getToken(): String = prefs.token

    @JavascriptInterface
    fun setToken(token: String) {
        prefs.token = token
        if (token.isBlank()) {
            TurnCheckWorker.cancel(context)
        } else {
            TurnCheckWorker.schedule(context)
        }
    }

    @JavascriptInterface
    fun setUserId(id: Long) {
        prefs.userId = id
    }

    @JavascriptInterface
    fun appVersion(): String =
        context.packageManager.getPackageInfo(context.packageName, 0).versionName ?: "unknown"
}
