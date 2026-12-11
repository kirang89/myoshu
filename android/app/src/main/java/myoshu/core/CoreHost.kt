package myoshu.core

import android.annotation.SuppressLint
import android.content.Context
import android.content.Intent
import android.graphics.Color
import android.net.ConnectivityManager
import android.net.Network
import android.net.Uri
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.ViewGroup
import android.webkit.JavascriptInterface
import android.webkit.RenderProcessGoneDetail
import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import android.webkit.WebView
import androidx.core.content.edit
import androidx.webkit.WebViewAssetLoader
import androidx.webkit.WebViewClientCompat
import java.io.File
import java.util.UUID
import kotlin.coroutines.resume
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.suspendCancellableCoroutine
import myoshu.BuildConfig
import myoshu.ogs.OgsServer
import org.json.JSONObject
import org.json.JSONTokener

/** What the core needs from the app: the signed-in session's token. */
interface CoreSession {
    /** A current OGS access token, or "" when nobody is signed in. Called off the main thread. */
    fun accessToken(): String

    /** OGS refused the token, so the session is over. */
    fun tokenRefused()
}

/**
 * The TypeScript core (core/src/), running in a WebView that's also the board. The core holds the
 * OGS connection and each screen's state; this class turns its views into StateFlows and sends it
 * intents. The page draws only the board (webview/src/native/host.ts), so [board] goes where the
 * game screen wants it; everything else is native.
 *
 * It hides the page's lifecycle too: commands sent before the page is ready wait for it, and if
 * Android kills the WebView's renderer, a new WebView takes over with the same screens open.
 *
 * It tells the core when the network goes and comes back, so screens show what they saved and
 * ask OGS again as soon as they can.
 */
class CoreHost(private val context: Context, private val session: CoreSession) {
    /** The core's records, such as reviews: files in the app's own storage, kept until its data is cleared. */
    private val records = RecordStore(File(context.filesDir, "records"))

    private val main = Handler(Looper.getMainLooper())
    private val assets = WebViewAssetLoader.Builder()
        .addPathHandler("/assets/", WebViewAssetLoader.AssetsPathHandler(context))
        .build()

    private val gamesView = MutableStateFlow<GamesView?>(null)
    private val gameView = MutableStateFlow<GameView?>(null)
    private val aspect = MutableStateFlow(1f)
    private val drawnBoard = MutableStateFlow<Long?>(null)

    // Main thread only.
    private var ready = false
    private val waiting = mutableListOf<String>()
    private var gamesOpen = false
    private var gameOpen: Pair<Long, BoardLook>? = null

    private val webView = MutableStateFlow(newWebView())

    private val connectivity = context.getSystemService(ConnectivityManager::class.java)

    // Main thread only. The core assumes a network until told otherwise.
    private var online = connectivity.activeNetwork != null
    private val network = object : ConnectivityManager.NetworkCallback() {
        override fun onAvailable(network: Network) = networkChanged(true)

        override fun onLost(network: Network) = networkChanged(false)
    }

    init {
        if (!online) command("network(false)")
        connectivity.registerDefaultNetworkCallback(network, main)
    }

    val games: StateFlow<GamesView?> = gamesView.asStateFlow()
    val game: StateFlow<GameView?> = gameView.asStateFlow()

    /** Open challenges to accept. */
    val newGame = CoreScreen("NewGame", CoreJson::newGameView) { intent: NewGameIntent -> CoreJson.intent(intent) }

    /** The challenge form. */
    val createChallenge =
        CoreScreen("CreateChallenge", CoreJson::createChallengeView) { intent: CreateChallengeIntent -> CoreJson.intent(intent) }

    /** Every finished game of mine. */
    val pastGames = CoreScreen("PastGames", PastGamesJson::pastGamesView) { intent: PastGamesIntent -> PastGamesJson.intent(intent) }

    /** My profile. */
    // Kept between visits, so a reopened profile shows at once rather than its skeleton for a moment.
    val profile =
        CoreScreen("Profile", ProfileJson::profileView, keepsLastView = true) { intent: ProfileIntent -> ProfileJson.intent(intent) }

    private val screens = listOf(newGame, createChallenge, pastGames, profile)

    /** The view that draws the board. A new one replaces it if the old one's renderer dies. */
    val board: StateFlow<View> = webView.asStateFlow()

    /** The board's shape, width over height, as the page draws it (it differs by style and size). */
    val boardAspect: StateFlow<Float> = aspect.asStateFlow()

    /** The game whose board is on screen in [board], once Goban has drawn it; null before then. */
    val boardDrawn: StateFlow<Long?> = drawnBoard.asStateFlow()

    fun openGames() {
        gamesOpen = true
        command("openGames()")
    }

    fun closeGames() {
        gamesOpen = false
        gamesView.value = null
        command("closeGames()")
    }

    fun refreshGames() = command("gamesIntent(${quote("""{"type":"refresh"}""")})")

    fun withdrawChallenge(challengeId: Long) = command("gamesIntent(${quote(CoreJson.withdraw(challengeId).toString())})")

    fun openGame(gameId: Long, look: BoardLook) {
        gameOpen = gameId to look
        gameView.value = null
        drawnBoard.value = null
        command("openGame($gameId, ${quote(CoreJson.look(look).toString())})")
    }

    fun closeGame() {
        gameOpen = null
        gameView.value = null
        drawnBoard.value = null
        command("closeGame()")
    }

    fun send(intent: GameIntent) = command("gameIntent(${quote(CoreJson.intent(intent).toString())})")

    /** The open game's review as an SGF file, which the core builds; null when there's none, or the page isn't ready. */
    suspend fun reviewSgf(): String? = suspendCancellableCoroutine { done ->
        main.post {
            if (!ready) {
                done.resume(null)
            } else {
                // The result arrives as JSON: a string, or null.
                webView.value.evaluateJavascript("window.myoshu.reviewSgf()") { result ->
                    done.resume(runCatching { JSONTokener(result).nextValue() as? String }.getOrNull())
                }
            }
        }
    }

    fun restyle(look: BoardLook) {
        gameOpen = gameOpen?.copy(second = look)
        command("restyle(${quote(CoreJson.look(look).toString())})")
    }

    /** The session changed (signed in or out): the core connects again with the new token. */
    fun reconnect() {
        gamesView.value = null
        gameView.value = null
        screens.forEach { it.forget() }
        command("reconnect()")
    }

    fun destroy() {
        connectivity.unregisterNetworkCallback(network)
        webView.value.destroy()
    }

    private fun networkChanged(available: Boolean) {
        if (available == online) return
        online = available
        command("network($available)")
    }

    private fun command(call: String) {
        val script = "window.myoshu.$call"
        if (ready) webView.value.evaluateJavascript(script, null) else waiting += script
    }

    private fun pageReady() {
        ready = true
        waiting.forEach { webView.value.evaluateJavascript(it, null) }
        waiting.clear()
    }

    /** The renderer died: a new WebView, with the screens that were open opened again. */
    private fun replaceWebView() {
        val dead = webView.value
        ready = false
        waiting.clear()
        webView.value = newWebView()
        dead.destroy()
        if (!online) command("network(false)")
        if (gamesOpen) openGames()
        gameOpen?.let { (gameId, look) -> openGame(gameId, look) }
        screens.filter { it.isOpen }.forEach { it.open() }
    }

    // JavaScript is the core. Only the app's own assets load (AssetsOnlyClient), so no other page
    // runs in this WebView or reaches the bridge.
    @SuppressLint("SetJavaScriptEnabled")
    private fun newWebView(): WebView = WebView(context).apply {
        setBackgroundColor(Color.TRANSPARENT)
        // Fill whatever space the screen gives the board. Without this, Compose's AndroidView gives
        // it WRAP_CONTENT, and a WebView that wraps its content lays the page out 0px high, so the
        // page's height: 100% is 0 and the board is clipped away.
        layoutParams = ViewGroup.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)
        overScrollMode = View.OVER_SCROLL_NEVER
        isVerticalScrollBarEnabled = false
        isHorizontalScrollBarEnabled = false
        settings.javaScriptEnabled = true
        settings.domStorageEnabled = true
        settings.allowFileAccess = false
        settings.allowContentAccess = false
        // The stone sound plays for the opponent's moves too, which no tap starts.
        settings.mediaPlaybackRequiresUserGesture = false
        // A long press on the board marks a point (the page sees it as a hold); the WebView's own
        // long press, which would select or vibrate, stays out of it.
        setOnLongClickListener { true }
        isHapticFeedbackEnabled = false
        webViewClient = AssetsOnlyClient()
        addJavascriptInterface(Bridge(), "MyoshuNative")
        addJavascriptInterface(RecordsBridge(records), "MyoshuRecords")
        // chrome://inspect can debug the page in debug builds.
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        loadUrl(PAGE_URL)
    }

    /**
     * One of the core's screens without a board: opened while it's shown, its views decoded as they
     * come. The page's commands for it are open<name>, close<name> and <name>Intent. A screen that
     * [keepsLastView] shows its last view again at once when reopened, until the core sends a new one.
     */
    inner class CoreScreen<V, I>(
        private val name: String,
        private val decode: (JSONObject) -> V,
        private val keepsLastView: Boolean = false,
        private val encode: (I) -> JSONObject
    ) {
        private val state = MutableStateFlow<V?>(null)
        val view: StateFlow<V?> = state.asStateFlow()

        /** Set on the main thread, read on the bridge's. */
        @Volatile
        var isOpen = false
            private set

        fun open() {
            isOpen = true
            if (!keepsLastView) state.value = null
            command("open$name()")
        }

        fun close() {
            isOpen = false
            if (!keepsLastView) state.value = null
            command("close$name()")
        }

        fun send(intent: I) = command("${name.replaceFirstChar(Char::lowercase)}Intent(${quote(encode(intent).toString())})")

        internal fun show(viewJson: String) {
            if (isOpen) state.value = decode(JSONObject(viewJson))
        }

        /** The session changed: what was shown is someone else's. */
        internal fun forget() {
            state.value = null
        }
    }

    /** window.MyoshuNative, called on the WebView's own background thread. */
    private inner class Bridge {
        @JavascriptInterface
        fun getToken(): String = session.accessToken()

        @JavascriptInterface
        fun tokenRefused() = session.tokenRefused()

        @JavascriptInterface
        fun deviceId(): String = installId()

        @JavascriptInterface
        fun appVersion(): String = BuildConfig.VERSION_NAME

        @JavascriptInterface
        fun ogsServer(): String = OgsServer.url(context)

        @JavascriptInterface
        fun ready() {
            main.post(::pageReady)
        }

        @JavascriptInterface
        fun boardAspect(ratio: Double) {
            if (ratio > 0) aspect.value = ratio.toFloat()
        }

        @JavascriptInterface
        fun boardDrawn(gameId: Long) {
            main.post { if (gameOpen?.first == gameId) drawnBoard.value = gameId }
        }

        @JavascriptInterface
        fun showGames(viewJson: String) {
            if (gamesOpen) gamesView.value = CoreJson.gamesView(JSONObject(viewJson))
        }

        @JavascriptInterface
        fun showNewGame(viewJson: String) = newGame.show(viewJson)

        @JavascriptInterface
        fun showCreateChallenge(viewJson: String) = createChallenge.show(viewJson)

        @JavascriptInterface
        fun showPastGames(viewJson: String) = pastGames.show(viewJson)

        @JavascriptInterface
        fun showProfile(viewJson: String) = profile.show(viewJson)

        @JavascriptInterface
        fun showGame(viewJson: String) {
            val view = CoreJson.gameView(JSONObject(viewJson))
            if (gameOpen?.first == view.gameId) gameView.value = view
        }
    }

    /** Loads only the app's own page; links elsewhere open in the browser. Reads from OGS's termination API go through [TerminationApi]. */
    private inner class AssetsOnlyClient : WebViewClientCompat() {
        override fun shouldInterceptRequest(view: WebView, request: WebResourceRequest): WebResourceResponse? =
            assets.shouldInterceptRequest(request.url) ?: TerminationApi.intercept(request)

        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            if (request.url.host == WebViewAssetLoader.DEFAULT_DOMAIN) return false
            context.startActivity(Intent(Intent.ACTION_VIEW, request.url).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
            return true
        }

        /** The renderer crashed or was killed for memory. Without this the app would crash too. */
        override fun onRenderProcessGone(view: WebView, detail: RenderProcessGoneDetail): Boolean {
            if (view === webView.value) main.post(::replaceWebView)
            return true
        }
    }

    /** A stable id for this install, which OGS asks for when the socket logs in. */
    private fun installId(): String {
        val prefs = context.getSharedPreferences("core", Context.MODE_PRIVATE)
        return prefs.getString(INSTALL_ID, null) ?: UUID.randomUUID().toString().also { prefs.edit { putString(INSTALL_ID, it) } }
    }

    private companion object {
        /** https://appassets.androidplatform.net is a secure origin, so the page gets what any web page would. */
        val PAGE_URL: String = Uri.Builder()
            .scheme("https")
            .authority(WebViewAssetLoader.DEFAULT_DOMAIN)
            .path("/assets/web/index.html")
            .build()
            .toString()

        const val INSTALL_ID = "install_id"

        /** A string as a JavaScript string literal (JSON's string syntax is JavaScript's). */
        fun quote(text: String): String = JSONObject.quote(text)
    }
}

/**
 * window.MyoshuRecords: the core's records (Platform.loadRecord and saveRecord), called on the
 * WebView's background thread. A write is on disk before it answers.
 */
private class RecordsBridge(private val records: RecordStore) {
    @JavascriptInterface
    fun loadRecord(key: String): String? = records.load(key)

    @JavascriptInterface
    fun saveRecord(key: String, text: String): Boolean = records.save(key, text)
}
