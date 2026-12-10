package kimyou.core

import java.io.File
import java.nio.file.Files
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class RecordStoreTest {
    private val dir = Files.createTempDirectory("records").toFile()

    @Test
    fun `a record saved reads back, under any key, and a new save replaces it`() {
        val store = RecordStore(File(dir, "records"))
        val key = "review|https://online-go.com|123|456"
        assertNull(store.load(key))
        assertTrue(store.save(key, "{\"version\":2,\"note\":\"é ✓\"}"))
        assertEquals("{\"version\":2,\"note\":\"é ✓\"}", RecordStore(File(dir, "records")).load(key))
        assertTrue(store.save(key, "second"))
        assertEquals("second", store.load(key))
        assertNull(store.load("$key|aside.1"))
        assertEquals(1, File(dir, "records").listFiles()?.size)
    }

    @Test
    fun `a record that can't be written says so, and the last copy stays`() {
        val blocked = File(dir, "blocked")
        val store = RecordStore(blocked)
        // A file where the folder should be: nothing can be written there.
        blocked.writeText("not a folder")
        assertFalse(store.save("key", "text"))
        assertNull(store.load("key"))

        val records = File(dir, "kept")
        val kept = RecordStore(records)
        assertTrue(kept.save("key", "first"))
        records.setWritable(false)
        try {
            assertFalse(kept.save("key", "second"))
        } finally {
            records.setWritable(true)
        }
        assertEquals("first", kept.load("key"))
    }
}
