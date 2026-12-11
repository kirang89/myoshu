package myoshu.games

/** How tall a section's rows are: one line, today's two lines, or roomy with a picture of the board. */
enum class RowSize { COMPACT, STANDARD, ROOMY }

/** The groups on the games list. Listed least urgent first: the order they're made compact in. */
enum class ListSection { FINISHED, WAITING, THEIRS, SCORING, MINE }

/**
 * The list's measurements, in dp, so [rowSizes] can add up how tall the list would be. The rows
 * are drawn at exactly these heights.
 */
data class ListMeasures(
    val heading: Float,
    val finishedHeading: Float,
    val gap: Float,
    val compact: Float = 48f,
    val standard: Float = 72f,
    val roomy: Float = 104f,
    /** How far past the screen a list may run and still count as fitting: a short scroll. */
    val overflow: Float = 24f
) {
    fun row(size: RowSize, section: ListSection): Float = when (size) {
        RowSize.COMPACT -> compact

        RowSize.STANDARD -> standard

        // A challenge has no board to picture, so it keeps its two lines.
        RowSize.ROOMY -> if (section == ListSection.WAITING) standard else roomy
    }
}

/**
 * How big each section's rows are, given how many rows each has and the height there is to show
 * them in. Everything roomy if it all fits that way; otherwise today's two-line rows, with sections
 * made compact one at a time, least urgent first, until the list fits or everything is compact.
 * A list that runs past the screen by no more than [ListMeasures.overflow] fits. A section's rows
 * are always all one size.
 */
fun rowSizes(counts: Map<ListSection, Int>, available: Float, measures: ListMeasures): Map<ListSection, RowSize> {
    val shown = counts.filterValues { it > 0 }
    val sizes = shown.mapValuesTo(mutableMapOf()) { RowSize.ROOMY }
    if (listHeight(shown, sizes, measures) <= available + measures.overflow) return sizes
    sizes.replaceAll { _, _ -> RowSize.STANDARD }
    for (section in ListSection.entries) {
        if (listHeight(shown, sizes, measures) <= available + measures.overflow) break
        if (section in sizes) sizes[section] = RowSize.COMPACT
    }
    return sizes
}

/** How tall the list's sections are with these row sizes: headings, rows and the gaps under them. */
fun listHeight(counts: Map<ListSection, Int>, sizes: Map<ListSection, RowSize>, measures: ListMeasures): Float =
    counts.entries.sumOf { (section, count) ->
        val heading = if (section == ListSection.FINISHED) measures.finishedHeading else measures.heading
        val row = measures.row(sizes[section] ?: RowSize.STANDARD, section) + measures.gap
        (heading + count * row).toDouble()
    }.toFloat()
