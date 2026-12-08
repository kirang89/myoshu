package kimyou.settings

import android.content.Context
import androidx.core.content.edit
import kimyou.core.BoardStyle
import kimyou.design.Palette
import kimyou.design.ThemeChoice
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/** The person's choices for how the app looks, kept across launches. */
class AppSettings(context: Context) {
    private val prefs = context.getSharedPreferences("settings", Context.MODE_PRIVATE)
    private val themeChoice = MutableStateFlow(enumOr(prefs.getString(THEME, null), ThemeChoice.SYSTEM))
    private val boardStyleChoice = MutableStateFlow(enumOr(prefs.getString(BOARD_STYLE, null), BoardStyle.CLASSIC))
    private val paletteChoice = MutableStateFlow(enumOr(prefs.getString(PALETTE, null), Palette.KIMYOU))

    val theme: StateFlow<ThemeChoice> = themeChoice.asStateFlow()
    val boardStyle: StateFlow<BoardStyle> = boardStyleChoice.asStateFlow()
    val palette: StateFlow<Palette> = paletteChoice.asStateFlow()

    fun setTheme(choice: ThemeChoice) {
        themeChoice.value = choice
        prefs.edit { putString(THEME, choice.name) }
    }

    fun setPalette(palette: Palette) {
        paletteChoice.value = palette
        prefs.edit { putString(PALETTE, palette.name) }
    }

    fun setBoardStyle(style: BoardStyle) {
        boardStyleChoice.value = style
        prefs.edit { putString(BOARD_STYLE, style.name) }
    }

    private companion object {
        const val THEME = "theme"
        const val BOARD_STYLE = "board_style"
        const val PALETTE = "palette"

        inline fun <reified E : Enum<E>> enumOr(name: String?, default: E): E = enumValues<E>().firstOrNull { it.name == name } ?: default
    }
}
