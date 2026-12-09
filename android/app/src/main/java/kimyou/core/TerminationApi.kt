package kimyou.core

import android.webkit.WebResourceRequest
import android.webkit.WebResourceResponse
import androidx.webkit.WebViewAssetLoader
import java.io.ByteArrayInputStream
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * OGS's termination API, where the rating history comes from, sends no CORS headers, so the page
 * (at https://appassets.androidplatform.net) can't read its answers. The WebView hands this its
 * requests; this fetches those itself and adds the header. The core asks without a token, as a
 * plain GET, so there's no preflight to answer (connection.ts, readText).
 */
internal object TerminationApi {
    private const val HOST = "online-go.com"
    private const val PATH = "/termination-api/"
    private const val TIMEOUT_MS = 20_000
    private const val BAD_GATEWAY = 502
    private val corsHeaders = mapOf("Access-Control-Allow-Origin" to "https://${WebViewAssetLoader.DEFAULT_DOMAIN}")

    /** The answer for a request to the termination API, or null for any other request. Blocks: called on the WebView's own thread. */
    fun intercept(request: WebResourceRequest): WebResourceResponse? {
        val url = request.url
        if (!isTerminationApi(request)) return null
        return try {
            fetch(URL(url.toString()))
        } catch (_: IOException) {
            // An answer the page can read, rather than a CORS failure, so the core says what went wrong.
            WebResourceResponse("text/plain", "utf-8", BAD_GATEWAY, "Bad Gateway", corsHeaders, ByteArrayInputStream(ByteArray(0)))
        }
    }

    private fun isTerminationApi(request: WebResourceRequest): Boolean {
        val url = request.url
        return request.method == "GET" && url.scheme == "https" && url.host == HOST && url.path?.startsWith(PATH) == true
    }

    private fun fetch(url: URL): WebResourceResponse {
        val connection = url.openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            val status = connection.responseCode
            val body = (if (status < HttpURLConnection.HTTP_BAD_REQUEST) connection.inputStream else connection.errorStream)
                ?.use { it.readBytes() } ?: ByteArray(0)
            val reason = connection.responseMessage?.takeIf { it.isNotBlank() } ?: "Status $status"
            val type = connection.contentType?.substringBefore(';')?.trim() ?: "text/plain"
            return WebResourceResponse(type, "utf-8", status, reason, corsHeaders, ByteArrayInputStream(body))
        } finally {
            connection.disconnect()
        }
    }
}
