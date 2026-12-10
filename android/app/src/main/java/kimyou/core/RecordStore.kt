package kimyou.core

import androidx.core.util.AtomicFile
import java.io.File
import java.io.FileOutputStream
import java.io.IOException
import java.net.URLEncoder

/**
 * The core's records (Platform.saveRecord): the person's own work, such as reviews of finished
 * games, which nothing else has. One file each in [dir], written whole and synced to disk before
 * [save] returns, through a temporary file, so a crash mid-write leaves the last good copy. The
 * WebView's localStorage, by contrast, reaches disk a few seconds after a change.
 */
class RecordStore(private val dir: File) {
    /** The record saved under [key], or null if there's none (or it can't be read). */
    fun load(key: String): String? {
        val file = AtomicFile(fileOf(key))
        if (!file.baseFile.exists()) return null
        return try {
            file.readFully().toString(Charsets.UTF_8)
        } catch (expected: IOException) {
            null
        }
    }

    /** Saves [text] under [key]; false if it couldn't be written, in which case the last copy stays. */
    fun save(key: String, text: String): Boolean {
        val file = AtomicFile(fileOf(key))
        var out: FileOutputStream? = null
        return try {
            if (!dir.isDirectory && !dir.mkdirs()) throw IOException("Couldn't make $dir")
            out = file.startWrite()
            out.write(text.toByteArray(Charsets.UTF_8))
            file.finishWrite(out)
            true
        } catch (expected: IOException) {
            out?.let(file::failWrite)
            false
        }
    }

    /** Keys hold "|", ":" and "/" (the OGS server); encoded, any key is one plain file name. */
    private fun fileOf(key: String) = File(dir, URLEncoder.encode(key, "UTF-8"))
}
