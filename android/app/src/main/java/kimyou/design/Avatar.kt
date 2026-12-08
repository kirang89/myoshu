package kimyou.design

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.produceState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import java.io.File
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * A player's OGS avatar in a circle. Until the image is in, or if there's none, the circle shows
 * the first letter of [name], and the image fades in over it once loaded. Decorative: whatever
 * it's for says so itself.
 */
@Composable
fun Avatar(name: String?, url: String?, modifier: Modifier = Modifier, size: Dp = 32.dp) {
    val context = LocalContext.current
    val bitmap by produceState<Bitmap?>(AvatarCache.cached(url), url) {
        if (value == null && url != null) value = AvatarCache.load(context, url)
    }
    val shown by animateFloatAsState(
        if (bitmap != null) 1f else 0f,
        MaterialTheme.motionScheme.defaultEffectsSpec(),
        label = "avatar"
    )
    Box(
        modifier
            .size(size)
            .clip(CircleShape)
            .background(MaterialTheme.colorScheme.primaryContainer),
        contentAlignment = Alignment.Center
    ) {
        name?.firstOrNull()?.let { initial ->
            Text(
                initial.uppercase(),
                style = MaterialTheme.typography.titleSmall,
                color = MaterialTheme.colorScheme.onPrimaryContainer
            )
        }
        bitmap?.let {
            Image(
                it.asImageBitmap(),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .matchParentSize()
                    .graphicsLayer { alpha = shown }
            )
        }
    }
}

/**
 * Avatars by URL: in memory while the app runs, and on disk so the next launch has them at
 * once. An avatar changed on OGS gets a new URL, so a cached one never goes stale.
 */
private object AvatarCache {
    private val memory = mutableMapOf<String, Bitmap>()

    fun cached(url: String?): Bitmap? = url?.let { synchronized(memory) { memory[it] } }

    /** The avatar, from disk or else from OGS; null if it can't be had (offline, say). */
    suspend fun load(context: Context, url: String): Bitmap? = withContext(Dispatchers.IO) {
        val file = File(File(context.cacheDir, "avatars").apply { mkdirs() }, sha1(url))
        val bitmap = BitmapFactory.decodeFile(file.path) ?: download(url, file)
        bitmap?.also { synchronized(memory) { memory[url] = it } }
    }

    private fun download(url: String, file: File): Bitmap? {
        val bytes = try {
            fetch(url)
        } catch (expected: IOException) {
            null
        } ?: return null
        return BitmapFactory.decodeByteArray(bytes, 0, bytes.size)?.also { keep(bytes, file) }
    }

    /** Saves the image for next time; if it can't be saved, it's simply fetched again then. */
    private fun keep(bytes: ByteArray, file: File) {
        try {
            file.writeBytes(bytes)
        } catch (expected: IOException) {
            file.delete()
        }
    }

    /** The image's bytes, or null if OGS didn't answer with one. */
    private fun fetch(url: String): ByteArray? {
        val connection = URL(url).openConnection() as HttpURLConnection
        try {
            connection.connectTimeout = TIMEOUT_MS
            connection.readTimeout = TIMEOUT_MS
            if (connection.responseCode != HttpURLConnection.HTTP_OK) return null
            return connection.inputStream.use { it.readBytes() }
        } finally {
            connection.disconnect()
        }
    }

    private fun sha1(text: String): String = MessageDigest.getInstance("SHA-1").digest(text.toByteArray()).joinToString("") {
        "%02x".format(it)
    }

    private const val TIMEOUT_MS = 15_000
}
