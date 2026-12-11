package myoshu.app

import android.content.ContentValues
import android.content.Context
import android.provider.MediaStore
import java.io.IOException

/**
 * Saves [text] to Downloads as [name], through MediaStore, which needs no permission. Returns the
 * name it was saved under: MediaStore numbers a name that's taken, as "name (1).sgf".
 */
@Throws(IOException::class)
fun Context.saveToDownloads(name: String, mimeType: String, text: String): String {
    val values = ContentValues().apply {
        put(MediaStore.Downloads.DISPLAY_NAME, name)
        put(MediaStore.Downloads.MIME_TYPE, mimeType)
        put(MediaStore.Downloads.IS_PENDING, 1)
    }
    val uri = contentResolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values)
        ?: throw IOException("Downloads wouldn't take $name")
    try {
        val out = contentResolver.openOutputStream(uri) ?: throw IOException("Couldn't write $name")
        out.use { it.write(text.toByteArray(Charsets.UTF_8)) }
        contentResolver.update(uri, ContentValues().apply { put(MediaStore.Downloads.IS_PENDING, 0) }, null, null)
    } catch (failed: IOException) {
        contentResolver.delete(uri, null, null)
        throw failed
    }
    return contentResolver.query(uri, arrayOf(MediaStore.Downloads.DISPLAY_NAME), null, null, null)?.use { row ->
        if (row.moveToFirst()) row.getString(0) else null
    } ?: name
}
