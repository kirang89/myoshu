// A finished game's review, as the game screen runs it: the move tree (game/review.ts), the move
// shown, undo, the marks popup and the tree sheet, and the views of all of it. It opens at the
// game's final position, always. Every change is saved at once (reviews.ts); undo is kept for as
// long as the game is open.
import type { ChatMessage } from '../game/chat.ts';
import { recordUpTo, samePoint } from '../game/game-record.ts';
import type { Color, GameRecord, Point } from '../game/game-record.ts';
import {
  branches,
  branchPoint,
  childPlaying,
  colorAfter,
  fitsRecord,
  forkOf,
  isEmptyReview,
  lineEnd,
  lineIndex,
  nextOf,
  MARK_KINDS,
  nodeOf,
  parentOf,
  pathTo,
  RATINGS,
  reviewCounts,
  reviewOf,
  sameDepth,
  stepped,
  treeColumns,
  variations,
  variationsFrom,
  withMark,
  withMove,
  withNote,
  withoutNode,
} from '../game/review.ts';
import type { MarkKind, Rating, Review, ReviewNode } from '../game/review.ts';
import { positionOf, withPlayed } from '../game/rules.ts';
import type { BoardMark } from '../game/rules.ts';
import { reviewSgf, reviewSgfName } from '../game/sgf.ts';
import type { ReviewStore } from '../reviews.ts';
import type { BoardView, GameIntent, LineSwitcher, MoveNavigation, NextMove, RatingChoice, ReviewView, SliderMarker, TreeView } from './views.ts';

export interface ReviewSession {
  /** The game, as last sent: its headers go in the SGF. Its moves are the review's trunk. */
  readonly record: GameRecord;
  /** Takes the record again when OGS sends it again. False if its moves aren't the review's (the review should start over). */
  receive(record: GameRecord): boolean;
  /** Handles a review intent; false for one that isn't a review's. */
  dispatch(intent: GameIntent): boolean;
  view(chat: ReadonlyArray<ChatMessage>): ReviewView;
  board(): BoardView;
  /** The record up to the shown move (with a variation's moves), for a renderer that rebuilds it. */
  shownRecord(): GameRecord;
  navigation(): MoveNavigation;
  sgf(chat: ReadonlyArray<ChatMessage>, server: string): string;
}

const RATING_CHOICES: Readonly<Record<Rating, RatingChoice>> = {
  good: { rating: 'good', glyph: '!', label: 'Good move' },
  bad: { rating: 'bad', glyph: '?', label: 'Bad move' },
  interesting: { rating: 'interesting', glyph: '!?', label: 'Interesting' },
  doubtful: { rating: 'doubtful', glyph: '?!', label: 'Doubtful' },
};

const MARK_LABELS: Readonly<Record<MarkKind, string>> = {
  triangle: 'Triangle',
  square: 'Square',
  circle: 'Circle',
  cross: 'Cross',
  letter: 'Letter',
  number: 'Number',
};

/** Columns as Go players name them: no I. */
const COLUMNS = 'ABCDEFGHJKLMNOPQRSTUVWXYZ';

/** How many changes undo goes back through. */
const MAX_UNDO = 200;

export function openReview(start: GameRecord, store: ReviewStore | null): ReviewSession {
  let record = start;
  let review: Review = store?.open(record) ?? reviewOf(record);
  let current: ReviewNode = nodeOf(review, review.latest);
  let undo: Array<{ readonly review: Review; readonly current: number }> = [];
  let marking: Point | null = null;
  let treeOpen = false;
  let notice = '';
  let noticeId = 0;
  /** Whoever plays the game's first move, which is who plays first from the start. */
  const firstColor: Color = record.moves[record.setupMoves]?.color ?? record.nextColor;
  /** Each move's record, built from its parent's, so a long line replays a move at a time. */
  const records = new Map<number, GameRecord>([[0, recordUpTo(record, 0)]]);

  /** The record after the node's moves, in play (no result), to try moves from. */
  function recordAt(node: ReviewNode): GameRecord {
    const known = records.get(node.id);
    if (known) {
      return known;
    }
    // Up to the nearest move already built, then down again a move at a time.
    const path = pathTo(review, node);
    let built = 0;
    for (let i = path.length - 1; i >= 0; i -= 1) {
      if (records.has(path[i]?.id ?? -1)) {
        built = i;
        break;
      }
    }
    let at = records.get(path[built]?.id ?? 0) ?? recordUpTo(record, 0);
    for (const step of path.slice(built + 1)) {
      const played = step.move ? withPlayed(at, step.move) : null;
      if (!played?.ok) {
        // Only a move that was refused when tried could get here, and none is kept.
        throw new Error(`Move ${step.id} of the review can't be replayed.`);
      }
      at = played.record;
      records.set(step.id, at);
    }
    return at;
  }

  /** The record the board shows: the game itself at its last move (with its scoring), else the move's own. */
  function shownRecord(): GameRecord {
    return current.trunk && current.depth === review.latest ? record : recordAt(current);
  }

  function change(next: Review, nextCurrent: ReviewNode = current): void {
    if (next === review) {
      return;
    }
    undo = [...undo.slice(-(MAX_UNDO - 1)), { review, current: current.id }];
    review = next;
    current = nodeOf(review, nextCurrent.id);
    persist();
  }

  /** Saves the review after a change; it's the person's work, so failing says so. */
  function persist(): void {
    if (store && !store.save(record.id, review)) {
      say('Couldn’t save the review on this phone.');
    }
  }

  function show(node: ReviewNode | null): void {
    if (node) {
      current = node;
    }
    marking = null;
  }

  function say(text: string): void {
    notice = text;
    noticeId += 1;
  }

  /** Which move put each stone on the board: the latest on the way to the shown move to play there. */
  function placedBy(): Map<string, ReviewNode> {
    const placed = new Map<string, ReviewNode>();
    for (const node of pathTo(review, current)) {
      if (node.move?.point) {
        placed.set(key(node.move.point), node);
      }
    }
    return placed;
  }

  function tap(point: Point): void {
    marking = null;
    const stone = positionOf(shownRecord()).stones.find(s => samePoint(s, point));
    if (stone) {
      // A stone: the move that put it there (the start for a setup stone).
      show(placedBy().get(key(point)) ?? nodeOf(review, 0));
      return;
    }
    const move = { color: colorAfter(current, firstColor), point: { x: point.x, y: point.y } };
    const existing = childPlaying(review, current, move);
    if (existing) {
      show(existing);
      return;
    }
    const played = withPlayed(recordAt(current), move);
    if (!played.ok) {
      say(played.reason);
      return;
    }
    const added = withMove(review, current, move);
    records.set(added.node.id, played.record);
    change(added.review, added.node);
  }

  function dispatch(intent: GameIntent): boolean {
    switch (intent.type) {
      case 'tap':
        tap(intent.point);
        return true;
      case 'show-move':
        show(trunkAt(Math.min(Math.max(0, Math.trunc(intent.move)), review.latest)));
        return true;
      case 'show-node':
        show(review.nodes.get(intent.node) ?? null);
        return true;
      case 'step':
        show(stepped(review, current, Math.trunc(intent.by)));
        return true;
      case 'switch-line': {
        const fork = forkOf(review, current);
        const line = fork?.children[intent.line];
        if (fork && line !== undefined) {
          show(current.id === fork.id ? nodeOf(review, line) : sameDepth(review, fork, intent.line, current.depth - fork.depth));
        }
        return true;
      }
      case 'leave-variation':
        show(branchPoint(review, current));
        return true;
      case 'hold':
        marking = { x: intent.point.x, y: intent.point.y };
        return true;
      case 'mark':
        marking = null;
        change(withMark(review, current, intent.point, intent.kind));
        return true;
      case 'close-marks':
        marking = null;
        return true;
      case 'save-note':
        change(withNote(review, current, intent.text, intent.rating !== null && RATINGS.includes(intent.rating) ? intent.rating : null));
        return true;
      case 'delete-node': {
        const node = review.nodes.get(intent.node);
        if (node && !node.trunk) {
          // Showing a move that goes: show the move before the deleted ones.
          const showing = pathTo(review, current).some(n => n.id === node.id) ? (parentOf(review, node) ?? current) : current;
          change(withoutNode(review, node), showing);
        }
        return true;
      }
      case 'undo': {
        const last = undo.pop();
        if (last) {
          review = last.review;
          current = review.nodes.get(last.current) ?? nodeOf(review, 0);
          marking = null;
          persist();
        }
        return true;
      }
      case 'open-tree':
      case 'close-tree':
        treeOpen = intent.type === 'open-tree';
        return true;
      default:
        return false;
    }
  }

  function trunkAt(move: number): ReviewNode {
    return nodeOf(review, move);
  }

  function labelOf(node: ReviewNode): string {
    if (node.trunk) {
      return node.depth === 0 ? 'Start' : `Move ${node.depth}`;
    }
    const from = branchPoint(review, node);
    return `${from.depth} + ${node.depth - from.depth}`;
  }

  function pointName(point: Point): string {
    return `${COLUMNS[point.x] ?? '?'}${record.size - point.y}`;
  }

  function linesView(): LineSwitcher | null {
    const fork = forkOf(review, current);
    if (!fork) {
      return null;
    }
    // At the fork itself, the line › takes, if any: after the game's last move, none is.
    const next = nextOf(review, fork);
    const selected = current.id === fork.id ? (next ? fork.children.indexOf(next.id) : -1) : lineIndex(review, fork, current);
    return {
      from: labelOf(fork),
      lines: fork.children.map((id, i) => {
        const child = nodeOf(review, id);
        return {
          letter: letterOf(i),
          label: child.trunk ? 'Game' : child.move?.point ? pointName(child.move.point) : 'Pass',
          color: child.move?.color ?? 'black',
          selected: i === selected,
        };
      }),
    };
  }

  function markersView(): ReadonlyArray<SliderMarker> {
    const here = branchPoint(review, current).depth;
    const markers: Array<SliderMarker> = [];
    for (let move = 0; move <= review.latest; move += 1) {
      const node = trunkAt(move);
      const summary = summaryAt(node, variationsFrom(review, node).length);
      if (summary) {
        markers.push({ move, summary, tooltip: `${move === 0 ? 'Start' : `Move ${move}`}: ${summary}`, shown: move === here });
      }
    }
    return markers;
  }

  function treeView(): TreeView {
    const columns = treeColumns(review);
    const onPath = new Set(pathTo(review, current).map(node => node.id));
    const nodes = [...review.nodes.values()].map(node => ({
      id: node.id,
      row: node.depth,
      column: columns.get(node.id) ?? 0,
      parent: node.parent,
      color: node.move?.color ?? null,
      number: node.trunk ? '' : String(node.depth - branchPoint(review, node).depth),
      label: labelOf(node),
      trunk: node.trunk,
      hasNote: node.note !== '',
      rating: node.rating ? RATING_CHOICES[node.rating].glyph : '',
      hasMarks: node.marks.length > 0,
      current: node.id === current.id,
      onPath: onPath.has(node.id),
    }));
    nodes.sort((a, b) => a.row - b.row || a.column - b.column);
    const where = current.depth === 0 ? 'the start' : current.trunk ? `move ${current.depth}` : labelOf(current);
    return {
      title: 'Game tree',
      subtitle: `${plural(variations(review).length, 'variation')} · you’re at ${where}`,
      rows: Math.max(...nodes.map(node => node.row)) + 1,
      columns: Math.max(...nodes.map(node => node.column)) + 1,
      nodes,
    };
  }

  function view(chat: ReadonlyArray<ChatMessage>): ReviewView {
    const from = branchPoint(review, current);
    const inVariation = !current.trunk;
    const lines = linesView();
    const variation =
      inVariation && !lines
        ? {
            text: `From move ${from.depth} · ${current.depth - from.depth}/${lineEnd(review, current).depth - from.depth}`,
            spoken: `Variation from move ${from.depth}. Back to the game`,
          }
        : null;
    const empty = isEmptyReview(review);
    const counts = reviewCounts(review);
    const markingNode = marking ? current.marks.find(mark => marking !== null && samePoint(mark, marking)) : undefined;
    return {
      label: labelOf(current) === 'Start' ? 'Move 0' : labelOf(current),
      sublabel: inVariation ? 'variation' : `of ${review.latest}`,
      spoken: inVariation ? `Variation from move ${from.depth}, move ${current.depth - from.depth}` : `Move ${current.depth} of ${review.latest}`,
      canGoBack: current.parent !== null,
      canGoForward: nextOf(review, current) !== null,
      lines,
      variation,
      hint: !lines && !variation && empty && undo.length === 0 ? 'Tap a point to try a move · hold to mark' : '',
      canUndo: undo.length > 0,
      hasTree: variations(review).length > 0,
      note: {
        text: current.note,
        rating: current.rating ? RATING_CHOICES[current.rating] : null,
        title: inVariation ? `Note on variation ${labelOf(current)}` : current.depth === 0 ? 'Note on the start' : `Note on move ${current.depth}`,
        add: 'Add a note or rating',
        placeholder: 'What was going on here?',
      },
      ratings: RATINGS.map(rating => RATING_CHOICES[rating]),
      markers: markersView(),
      chatMoves: [...new Set(chat.map(message => message.move))].filter(move => move <= review.latest).toSorted((a, b) => a - b),
      marking: marking
        ? {
            point: marking,
            options: MARK_KINDS.map(kind => ({ kind, label: MARK_LABELS[kind], on: markingNode?.kind === kind })),
            canRemove: markingNode !== undefined,
          }
        : null,
      tree: treeOpen ? treeView() : null,
      notice,
      noticeId,
      download: {
        enabled: !empty,
        summary: empty ? 'Nothing added yet' : `${plural(counts.variations, 'variation')}, ${plural(counts.notes, 'note')}, ${plural(counts.marks, 'mark')}`,
        fileName: reviewSgfName(record),
      },
    };
  }

  function board(): BoardView {
    const position = positionOf(shownRecord());
    const from = branchPoint(review, current);
    const marks: Array<BoardMark> = current.marks.map(mark => ({
      x: mark.x,
      y: mark.y,
      kind: mark.kind === 'letter' || mark.kind === 'number' ? 'label' : mark.kind,
      text: mark.text,
    }));
    // A variation's stones carry their number from where it left the game, unless marked.
    const placed = placedBy();
    for (const stone of position.stones) {
      const node = placed.get(key(stone));
      if (node && !node.trunk && !marks.some(mark => samePoint(mark, stone))) {
        marks.push({ x: stone.x, y: stone.y, kind: 'label', text: String(node.depth - from.depth) });
      }
    }
    const next: Array<NextMove> = [];
    const main = nextOf(review, current);
    if (branches(review, current)) {
      current.children.forEach((id, i) => {
        const move = nodeOf(review, id).move;
        if (move?.point) {
          next.push({ x: move.point.x, y: move.point.y, color: move.color, letter: letterOf(i), main: id === main?.id });
        }
      });
    }
    return { ...position, preview: null, marks, next };
  }

  return {
    get record() {
      return record;
    },
    receive(next) {
      if (!fitsRecord(review, next)) {
        return false;
      }
      record = next;
      return true;
    },
    dispatch,
    view,
    board,
    shownRecord,
    navigation: () => ({ shown: branchPoint(review, current).depth, latest: review.latest, slider: true }),
    sgf: (chat, server) => reviewSgf(record, review, chat, server),
  };
}

/** What's on a move of the game, in words: "2 variations, a note". A variation's own notes and marks are inside it. */
function summaryAt(node: ReviewNode, variationCount: number): string {
  const parts: Array<string> = [];
  if (variationCount > 0) {
    parts.push(plural(variationCount, 'variation'));
  }
  if (node.rating) {
    parts.push(RATING_CHOICES[node.rating].label.toLowerCase());
  }
  if (node.note) {
    parts.push('a note');
  }
  if (node.marks.length > 0) {
    parts.push(node.marks.length === 1 ? 'a mark' : 'marks');
  }
  return parts.join(', ');
}

function letterOf(index: number): string {
  return String.fromCodePoint(65 + index);
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 ? '' : 's'}`;
}

function key(point: Point): string {
  return `${point.x},${point.y}`;
}
