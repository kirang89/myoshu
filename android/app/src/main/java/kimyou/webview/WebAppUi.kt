package kimyou.webview

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Bundle
import android.view.View
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import kimyou.AppUi
import kimyou.R

/**
 * The web app (webview/ in the repo, built into assets/web/) in a WebView. Its screens are URL
 * hashes (#/, #/game/<id>, #/settings), so the WebView's history is the back stack.
 */
class WebAppUi(private val context: Context, private val onGone: () -> Unit) : AppUi {
    // Serves the assets at https://appassets.androidplatform.net/assets/, a secure origin, so the
    // page gets localStorage, crypto.randomUUID and WebGL2 as in any browser.
    private val assets = WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
        .build()

    // JavaScript is the app. Only the app's own assets load (AssetsOnlyClient), so no other page
    // gets to run in it or reach the bridge.
    @SuppressLint("SetJavaScriptEnabled")
    private val webView = WebView(context).apply {
        setBackgroundColor(context.getColor(R.color.background))
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        webViewClient = AssetsOnlyClient()
        addJavascriptInterface(WebBridge(context), "KimyouNative")
    }

    override val view: View get() = webView

    override fun start(gameId: Long?, savedState: Bundle?) {
        // chrome://inspect can debug the page in debug builds.
        WebView.setWebContentsDebuggingEnabled(context.applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0)
        if (savedState == null || webView.restoreState(savedState) == null) {
            webView.loadUrl(pageUrl(gameId))
        }
    }

    override fun openGame(gameId: Long) {
        webView.evaluateJavascript("location.hash = '#/game/$gameId'", null)
    }

    override fun goBack(): Boolean {
        if (!webView.canGoBack()) return false
        webView.goBack()
        return true
    }

    override fun saveState(outState: Bundle) {
        webView.saveState(outState)
    }

    override fun destroy() {
        webView.destroy()
    }

    private fun pageUrl(gameId: Long?): String = Uri.Builder()
        .scheme("https")
        .authority(WebViewAssetLoader.DEFAULT_DOMAIN)
        .path("/assets/web/index.html")
        .apply { if (gameId != null) fragment("/game/$gameId") }
        .build()
        .toString()

    /** Loads only the app's own pages, since they can reach the bridge; other links open in the browser. */
    private inner class AssetsOnlyClient : WebViewClientCompat() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            assets.shouldInterceptRequest(request.url)

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.host == WebViewAssetLoader.DEFAULT_DOMAIN) return false
            context.startActivity(Intent(Intent.ACTION_VIEW, request.url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return true
        }

        /** The renderer crashed or was killed for memory. This WebView is dead; without this the app would crash too. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            onGone()
            return true
        }
    }
}
