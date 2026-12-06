package kimyou

import android.os.Bundle
import android.view.View

/**
 * The app's user interface, as MainActivity sees it. Today it's the web app in a WebView
 * (webview/WebAppUi.kt); a native UI would implement the same, and MainActivity, the background
 * check and notifications would stay as they are.
 *
 * An implementation that can die on its own (the WebView's renderer can be killed to free memory)
 * calls the onGone callback it was made with, and MainActivity starts over with a new one.
 */
interface AppUi {
    val view: View

    /** Shows my games, or one game when gameId isn't null. */
    fun start(gameId: Long?, savedState: Bundle?)

    fun openGame(gameId: Long)

    /** Goes back one screen. Returns false at the first screen, where the app should close. */
    fun goBack(): Boolean

    fun saveState(outState: Bundle)

    fun destroy()
}
