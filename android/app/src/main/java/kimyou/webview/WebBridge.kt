package kimyou.webview

import android.content.Context
import android.webkit.JavascriptInterface
import kimyou.account.AccountStore
import kimyou.turns.TurnCheckWorker

/**
 * window.KimyouNative in the web app: the core's Platform (webview/src/platform.ts) is built on
 * it. Every page in the WebView can call it, which is why WebAppUi only lets the app's own
 * assets load there.
 */
class WebBridge(private val context: Context) {
    private val account = AccountStore(context)

    @JavascriptInterface
    fun getToken(): String = account.token

    @JavascriptInterface
    fun setToken(token: String) {
        account.token = token
        if (token.isBlank()) TurnCheckWorker.cancel(context) else TurnCheckWorker.schedule(context)
    }

    @JavascriptInterface
    fun setUserId(id: Long) {
        account.userId = id
    }

    @JavascriptInterface
    fun appVersion(): String = context.packageManager.getPackageInfo(context.packageName, 0).versionName.orEmpty()
}
