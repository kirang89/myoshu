package `in`.kirang.kimyou

import android.Manifest
import android.content.Intent
import android.content.pm.ApplicationInfo
import android.net.Uri
import android.os.Bundle
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.activity.ComponentActivity
import androidx.activity.addCallback
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat

/**
 * One WebView showing the web app (web/, built into assets/web/). Kotlin only does what the page
 * can't: keep the token, check for my turn in the background, and show notifications.
 */
class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView

    private val askForNotifications = registerForActivityResult(ActivityResultContracts.RequestPermission()) {}

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        Notifications.createChannel(this)

        // chrome://inspect can debug the page in debug builds.
        val debuggable = applicationInfo.flags and ApplicationInfo.FLAG_DEBUGGABLE != 0
        WebView.setWebContentsDebuggingEnabled(debuggable)

        // Serves the app's assets at https://appassets.androidplatform.net/assets/, a secure origin,
        // so the page gets localStorage, crypto.randomUUID and WebGL2 as in any browser.
        val assets = WebViewAssetLoader.Builder()
            .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(this))
            .build()

        webView = WebView(this).apply {
            setBackgroundColor(getColor(R.color.background))
            settings.javaScriptEnabled = true
            settings.domStorageEnabled = true
            settings.allowFileAccess = false
            settings.allowContentAccess = false
            webViewClient = object : WebViewClientCompat() {
                override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
                    assets.shouldInterceptRequest(request.url)

                // Only the app's own pages load here, since they can reach the bridge; links to
                // anywhere else open in the browser.
                override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
                    if (request.url.host == WebViewAssetLoader.DEFAULT_DOMAIN) return false
                    startActivity(Intent(Intent.ACTION_VIEW, request.url))
                    return true
                }
            }
            addJavascriptInterface(Bridge(this@MainActivity), "KimyouNative")
        }
        setContentView(webView)

        // Android 15+ draws apps edge to edge, so keep the page clear of the system bars.
        ViewCompat.setOnApplyWindowInsetsListener(webView) { view, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom)
            WindowInsetsCompat.CONSUMED
        }

        // Screens are URL hashes, so the WebView's history is the back stack.
        onBackPressedDispatcher.addCallback(this) {
            if (webView.canGoBack()) webView.goBack() else finish()
        }

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) {
            webView.loadUrl(startUrl(gameIdOf(intent)))
        }
        askForNotifications.launch(Manifest.permission.POST_NOTIFICATIONS)
        if (Prefs(this).token.isNotBlank()) TurnCheckWorker.schedule(this)
    }

    /** A tapped notification while the app is open: go to that game. */
    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        gameIdOf(intent)?.let { webView.evaluateJavascript("location.hash = '#/game/$it'", null) }
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        webView.destroy()
        super.onDestroy()
    }

    private fun gameIdOf(intent: Intent?): Long? =
        intent?.getLongExtra(EXTRA_GAME_ID, 0L)?.takeIf { it != 0L }

    private fun startUrl(gameId: Long?): String =
        Uri.Builder()
            .scheme("https")
            .authority(WebViewAssetLoader.DEFAULT_DOMAIN)
            .path("/assets/web/index.html")
            .apply { if (gameId != null) fragment("/game/$gameId") }
            .build()
            .toString()

    companion object {
        const val EXTRA_GAME_ID = "game_id"
    }
}
