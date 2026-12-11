package myoshu.design

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontVariation
import androidx.compose.ui.text.font.FontWeight
import myoshu.R

private const val MIN_OPTICAL_SIZE = 9f
private const val MAX_OPTICAL_SIZE = 32f

// Declared before AlloTypography, which reads them as it is initialised.
private val allWeights = listOf(
    FontWeight.Thin,
    FontWeight.ExtraLight,
    FontWeight.Light,
    FontWeight.Normal,
    FontWeight.Medium,
    FontWeight.SemiBold,
    FontWeight.Bold,
    FontWeight.ExtraBold,
    FontWeight.Black
)

/**
 * Material's type scale set in Allo (allo.joshpuckett.me, SIL Open Font License, a friendlier
 * redraw of Inter). res/font/allo.ttf is the release's AlloVariableFriendly.woff2 converted to
 * TTF: weight and optical size axes, roundness fixed at Friendly, half the size of the full
 * variable font. Android doesn't set optical size by itself, so each style gets its own family
 * with the optical size matching its font size, as browsers do: headlines use the display cut.
 */
val AlloTypography: Typography = Typography().run {
    Typography(
        displayLarge = displayLarge.inAllo(),
        displayMedium = displayMedium.inAllo(),
        displaySmall = displaySmall.inAllo(),
        headlineLarge = headlineLarge.inAllo(),
        headlineMedium = headlineMedium.inAllo(),
        headlineSmall = headlineSmall.inAllo(),
        titleLarge = titleLarge.inAllo(),
        titleMedium = titleMedium.inAllo(),
        titleSmall = titleSmall.inAllo(),
        bodyLarge = bodyLarge.inAllo(),
        bodyMedium = bodyMedium.inAllo(),
        bodySmall = bodySmall.inAllo(),
        labelLarge = labelLarge.inAllo(),
        labelMedium = labelMedium.inAllo(),
        labelSmall = labelSmall.inAllo(),
        displayLargeEmphasized = displayLargeEmphasized.inAllo(),
        displayMediumEmphasized = displayMediumEmphasized.inAllo(),
        displaySmallEmphasized = displaySmallEmphasized.inAllo(),
        headlineLargeEmphasized = headlineLargeEmphasized.inAllo(),
        headlineMediumEmphasized = headlineMediumEmphasized.inAllo(),
        headlineSmallEmphasized = headlineSmallEmphasized.inAllo(),
        titleLargeEmphasized = titleLargeEmphasized.inAllo(),
        titleMediumEmphasized = titleMediumEmphasized.inAllo(),
        titleSmallEmphasized = titleSmallEmphasized.inAllo(),
        bodyLargeEmphasized = bodyLargeEmphasized.inAllo(),
        bodyMediumEmphasized = bodyMediumEmphasized.inAllo(),
        bodySmallEmphasized = bodySmallEmphasized.inAllo(),
        labelLargeEmphasized = labelLargeEmphasized.inAllo(),
        labelMediumEmphasized = labelMediumEmphasized.inAllo(),
        labelSmallEmphasized = labelSmallEmphasized.inAllo()
    )
}

private fun TextStyle.inAllo(): TextStyle = copy(fontFamily = allo(fontSize.value.coerceIn(MIN_OPTICAL_SIZE, MAX_OPTICAL_SIZE)))

/** Allo at one optical size, in every weight, so bold text in any style is drawn, not faked. */
private fun allo(opticalSize: Float): FontFamily = FontFamily(
    allWeights.map { weight ->
        Font(
            R.font.allo,
            weight = weight,
            variationSettings = FontVariation.Settings(
                FontVariation.weight(weight.weight),
                FontVariation.Setting("opsz", opticalSize)
            )
        )
    }
)
