package kimyou.game

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kimyou.R
import kimyou.core.GameIntent
import kimyou.core.ReviewIntent
import kimyou.core.StoneColor
import kimyou.core.TreeNode
import kimyou.core.TreeView

/** The context row's "Tree" button, once the review has a variation: opens the tree sheet, or closes it. */
@Composable
internal fun RowScope.TreeButton(open: Boolean, send: (GameIntent) -> Unit) {
    FilledTonalButton(
        onClick = { send(if (open) ReviewIntent.CloseTree else ReviewIntent.OpenTree) },
        contentPadding = PaddingValues(start = 12.dp, end = 16.dp),
        modifier = Modifier.height(40.dp)
    ) {
        Icon(painterResource(R.drawable.ic_account_tree), contentDescription = null, Modifier.size(18.dp))
        Spacer(Modifier.width(6.dp))
        Text(stringResource(R.string.tree))
    }
}

/**
 * The review as a tree, in a sheet over the bottom of the screen like the chat's: half open it
 * stops at the board's bottom edge, so the board follows each tap; dragged up it reaches the top
 * bar. One 40dp row per move from the start down, the move number in the margin; the game runs
 * down the first column and each variation in the nearest free column to its right. The path to
 * the shown move is drawn in the primary colour, and the tree scrolls to keep that move in view.
 */
@Composable
internal fun TreeSheet(tree: TreeView?, boardBottom: Float?, topBarBottom: Float, send: (GameIntent) -> Unit) {
    // Kept while the sheet slides away, after the core has closed it.
    var shown by remember { mutableStateOf(tree) }
    if (tree != null) shown = tree
    var expanded by rememberSaveable { mutableStateOf(false) }
    LaunchedEffect(tree != null) { if (tree == null) expanded = false }
    val density = LocalDensity.current
    BoxWithConstraints(Modifier.fillMaxSize()) {
        val full = (maxHeight - with(density) { topBarBottom.toDp() }).coerceAtLeast(MIN_HALF)
        val half =
            (boardBottom?.let { maxHeight - with(density) { it.toDp() } } ?: (maxHeight / 2)).coerceIn(MIN_HALF.coerceAtMost(full), full)
        val height by animateDpAsState(if (expanded) full else half, MaterialTheme.motionScheme.defaultSpatialSpec(), label = "tree height")
        AnimatedVisibility(
            tree != null,
            Modifier.align(Alignment.BottomCenter),
            enter = slideInVertically(MaterialTheme.motionScheme.defaultSpatialSpec()) { it },
            exit = slideOutVertically(MaterialTheme.motionScheme.fastSpatialSpec()) { it }
        ) {
            val view = shown ?: return@AnimatedVisibility
            Surface(
                modifier = Modifier.fillMaxWidth().height(height),
                shape = RoundedCornerShape(topStart = SHEET_CORNER, topEnd = SHEET_CORNER),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                shadowElevation = 3.dp
            ) {
                Column(Modifier.navigationBarsPadding()) {
                    SheetTop(
                        view.title,
                        expanded,
                        labels = SheetLabels(
                            expand = stringResource(R.string.expand_tree),
                            shrink = stringResource(R.string.shrink_tree),
                            close = stringResource(R.string.close_tree)
                        ),
                        toggle = { expanded = !expanded },
                        dragged = { up ->
                            when {
                                up -> expanded = true
                                expanded -> expanded = false
                                else -> send(ReviewIntent.CloseTree)
                            }
                        },
                        close = { send(ReviewIntent.CloseTree) },
                        subtitle = view.subtitle
                    )
                    Legend()
                    Tree(view, Modifier.weight(1f).fillMaxWidth(), send)
                }
            }
        }
    }
}

/** What the tree's glyphs mean: a note, a rating, marks, and a numbered stone for a move tried. */
@Composable
private fun Legend() {
    val variant = MaterialTheme.colorScheme.onSurfaceVariant
    val tertiary = MaterialTheme.colorScheme.tertiary
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp),
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalAlignment = Alignment.CenterVertically
    ) {
        val label = MaterialTheme.typography.labelMedium
        Icon(painterResource(R.drawable.ic_sticky_note), contentDescription = null, tint = tertiary, modifier = Modifier.size(14.dp))
        Text(stringResource(R.string.tree_legend_note), style = label, color = variant)
        Spacer(Modifier.width(6.dp))
        Text("!?", style = label, fontWeight = FontWeight.Bold, color = MaterialTheme.colorScheme.primary)
        Text(stringResource(R.string.tree_legend_rating), style = label, color = variant)
        Spacer(Modifier.width(6.dp))
        Icon(painterResource(R.drawable.ic_shapes), contentDescription = null, tint = tertiary, modifier = Modifier.size(14.dp))
        Text(stringResource(R.string.tree_legend_marks), style = label, color = variant)
        Spacer(Modifier.width(6.dp))
        Box(Modifier.size(16.dp).background(TRIED_STONE_BLACK, CircleShape), contentAlignment = Alignment.Center) {
            Text("1", fontSize = 9.sp, lineHeight = 9.sp, fontWeight = FontWeight.Bold, color = INK_ON_BLACK)
        }
        Text(stringResource(R.string.tree_legend_tried), style = label, color = variant)
    }
}

/** The tree's rows, in a list that scrolls both ways when there are more columns than fit. */
@Composable
private fun Tree(tree: TreeView, modifier: Modifier, send: (GameIntent) -> Unit) {
    val rows = remember(tree) { tree.nodes.groupBy { it.row } }
    val byId = remember(tree) { tree.nodes.associateBy { it.id } }
    val children = remember(tree) { tree.nodes.filter { it.parent != null }.groupBy { it.parent!! } }
    val current = tree.nodes.firstOrNull { it.current }
    val list = rememberLazyListState()
    val sideways = rememberScrollState()
    val density = LocalDensity.current
    // Keep the shown move in view: a couple of rows above it when it's off screen, and its column.
    LaunchedEffect(current?.id) {
        val node = current ?: return@LaunchedEffect
        val visible = list.layoutInfo.visibleItemsInfo
        val onScreen = visible.size > 2 && node.row > visible.first().index && node.row < visible.last().index
        if (!onScreen) list.animateScrollToItem((node.row - 2).coerceAtLeast(0))
        val x = with(density) { (MARGIN + COLUMN * node.column).roundToPx() }
        val column = with(density) { COLUMN.roundToPx() }
        if (x < sideways.value || x + column > sideways.value + sideways.viewportSize) {
            sideways.animateScrollTo((x - column).coerceAtLeast(0))
        }
    }
    BoxWithConstraints(modifier.padding(horizontal = 8.dp).padding(bottom = 8.dp)) {
        val width = maxOf(maxWidth, MARGIN + COLUMN * tree.columns + 16.dp)
        Box(
            Modifier
                .fillMaxSize()
                .background(MaterialTheme.colorScheme.surfaceContainer, MaterialTheme.shapes.large)
                .horizontalScroll(sideways)
        ) {
            LazyColumn(Modifier.width(width).fillMaxHeight(), state = list) {
                items((0 until tree.rows).toList(), key = { it }) { row ->
                    TreeRow(row, rows[row].orEmpty(), children, byId, current?.row == row, send)
                }
            }
        }
    }
}

/**
 * One move's row: its number in the margin (the whole row shows the game's move), the lines
 * coming into its stones from the row above and going on to the row below, and the stones.
 */
@Composable
private fun TreeRow(
    row: Int,
    nodes: List<TreeNode>,
    children: Map<Int, List<TreeNode>>,
    byId: Map<Int, TreeNode>,
    here: Boolean,
    send: (GameIntent) -> Unit
) {
    val trunk = nodes.firstOrNull { it.trunk }
    val primary = MaterialTheme.colorScheme.primary
    val outline = MaterialTheme.colorScheme.outline
    val highlight = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = HERE_ALPHA)
    Box(
        Modifier
            .fillMaxWidth()
            .height(ROW)
            .then(if (here) Modifier.background(highlight) else Modifier)
            .then(if (trunk != null) Modifier.clickable(onClickLabel = trunk.label) { send(ReviewIntent.ShowNode(trunk.id)) } else Modifier)
            .drawBehind { drawLines(nodes, children, byId, primary, outline) }
    ) {
        Text(
            if (row == 0) trunk?.label.orEmpty() else row.toString(),
            style = MaterialTheme.typography.labelLarge,
            fontWeight = if (here) FontWeight.SemiBold else FontWeight.Normal,
            color = if (here) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            modifier = Modifier.align(Alignment.CenterStart).width(MARGIN - 12.dp).padding(start = 4.dp),
            textAlign = TextAlign.End
        )
        for (node in nodes) TreeStone(node, send)
    }
}

/**
 * Each stone's line in from its parent, which sits in the row above: down from the top edge at the
 * parent's column, bending across to this stone's column. And the start of each child's line, from
 * this stone to the bottom edge. On the shown move's path, in the primary colour and thicker.
 */
private fun DrawScope.drawLines(
    nodes: List<TreeNode>,
    children: Map<Int, List<TreeNode>>,
    byId: Map<Int, TreeNode>,
    primary: Color,
    outline: Color
) {
    fun x(node: TreeNode) = (MARGIN + COLUMN * node.column + COLUMN / 2).toPx()
    val middle = size.height / 2
    for (node in nodes) {
        val parent = node.parent?.let(byId::get)
        if (parent != null) {
            val on = node.onPath && parent.onPath
            line(Offset(x(parent) + (x(node) - x(parent)) * BEND, 0f), Offset(x(node), middle), on, primary, outline)
        }
        for (child in children[node.id].orEmpty()) {
            val on = child.onPath && node.onPath
            line(Offset(x(node), middle), Offset(x(node) + (x(child) - x(node)) * BEND, size.height), on, primary, outline)
        }
    }
}

private fun DrawScope.line(from: Offset, to: Offset, on: Boolean, primary: Color, outline: Color) {
    drawLine(if (on) primary else outline, from, to, strokeWidth = (if (on) 2.5.dp else 1.5.dp).toPx())
}

/** Where a line from a parent to a child in another column crosses the row boundary, of the way across. */
private const val BEND = 0.9f

/**
 * A move's stone, with its number if it's a move tried; its rating at the top left, a note and
 * marks at the right; ringed if it's the shown move. A 40dp target; held, a tried move offers to
 * delete it and everything after it.
 */
@OptIn(ExperimentalFoundationApi::class)
@Composable
private fun TreeStone(node: TreeNode, send: (GameIntent) -> Unit) {
    var menu by remember { mutableStateOf(false) }
    val primary = MaterialTheme.colorScheme.primary
    val outline = MaterialTheme.colorScheme.outline
    val spoken = listOfNotNull(
        node.label,
        node.rating.takeIf { it.isNotEmpty() },
        stringResource(R.string.tree_node_note).takeIf { node.hasNote },
        stringResource(R.string.tree_node_marks).takeIf { node.hasMarks }
    ).joinToString(", ")
    Box(
        Modifier
            .offset(x = MARGIN + COLUMN * node.column)
            .size(COLUMN, ROW)
            .combinedClickable(
                onClick = { send(ReviewIntent.ShowNode(node.id)) },
                onLongClick = if (node.trunk) null else ({ menu = true })
            )
            .semantics {
                contentDescription = spoken
                selected = node.current
            }
            .drawBehind {
                val centre = Offset(size.width / 2, size.height / 2)
                if (node.current) drawCircle(primary, RING.toPx(), centre, style = Stroke(2.5.dp.toPx()))
                when (node.color) {
                    null -> drawCircle(outline, START_DOT.toPx(), centre)

                    else -> {
                        drawCircle(if (node.color == StoneColor.BLACK) TRIED_STONE_BLACK else TRIED_STONE_WHITE, STONE.toPx(), centre)
                        drawCircle(outline, STONE.toPx(), centre, style = Stroke(1.dp.toPx()))
                    }
                }
            },
        contentAlignment = Alignment.Center
    ) {
        if (node.number.isNotEmpty()) {
            Text(
                node.number,
                fontSize = 10.sp,
                lineHeight = 10.sp,
                fontWeight = FontWeight.SemiBold,
                color = if (node.color == StoneColor.BLACK) INK_ON_BLACK else INK_ON_WHITE
            )
        }
        if (node.rating.isNotEmpty()) {
            Text(
                node.rating,
                fontSize = 10.sp,
                lineHeight = 10.sp,
                fontWeight = FontWeight.Bold,
                color = primary,
                modifier = Modifier.align(Alignment.TopStart)
            )
        }
        if (node.hasNote) Glyph(R.drawable.ic_sticky_note, Alignment.TopEnd)
        if (node.hasMarks) Glyph(R.drawable.ic_shapes, Alignment.BottomEnd)
        DropdownMenu(expanded = menu, onDismissRequest = { menu = false }) {
            DropdownMenuItem(
                text = { Text(stringResource(R.string.delete_variation)) },
                leadingIcon = { Icon(painterResource(R.drawable.ic_delete), contentDescription = null) },
                onClick = {
                    menu = false
                    send(ReviewIntent.DeleteNode(node.id))
                }
            )
        }
    }
}

@Composable
private fun BoxScope.Glyph(icon: Int, alignment: Alignment) {
    Icon(
        painterResource(icon),
        contentDescription = null,
        tint = MaterialTheme.colorScheme.tertiary,
        modifier = Modifier.align(alignment).size(GLYPH)
    )
}

private val ROW = 40.dp
private val COLUMN = 40.dp

/** The move numbers' margin, left of the game's column. */
private val MARGIN = 52.dp
private val STONE = 10.dp
private val RING = 15.dp
private val START_DOT = 5.dp
private val GLYPH = 12.dp
private const val HERE_ALPHA = 0.55f

private val TRIED_STONE_BLACK = Color(0xFF151210)
private val TRIED_STONE_WHITE = Color(0xFFF2EDE6)
private val INK_ON_BLACK = Color(0xFFF2EDE6)
private val INK_ON_WHITE = Color(0xFF1A1510)
