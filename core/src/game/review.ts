// A finished game's review: a move tree. The game is the trunk; a move tried from any position
// branches off it, branches can branch, and any move, in the game or in a variation, can carry a
// note, a rating and marks. It follows the shape of Goban's move tree (and SGF's): each node is a
// move with its children in order, the first child the line › follows. A trunk node's first child
// is always the game's own next move.
//
// Plain data, never changed: every edit returns a new review, so undo is keeping the old one, and
// the review saves as JSON as it is. Nothing here knows the rules; rules.ts says whether a move
// can be played.
import { opponentOf, samePoint } from './game-record.ts';
import type { Color, GameRecord, Move, Point } from './game-record.ts';

/** Sabaki's move ratings, saved in SGF as TE[1], BM[1], IT[] and DO[]. */
export type Rating = 'good' | 'bad' | 'interesting' | 'doubtful';

export const RATINGS: ReadonlyArray<Rating> = ['good', 'bad', 'interesting', 'doubtful'];

export type MarkKind = 'triangle' | 'square' | 'circle' | 'cross' | 'letter' | 'number';

export const MARK_KINDS: ReadonlyArray<MarkKind> = ['triangle', 'square', 'circle', 'cross', 'letter', 'number'];

/** A mark on a point, on one move: it shows while that move is shown, as in SGF. */
export interface Mark {
  readonly x: number;
  readonly y: number;
  readonly kind: MarkKind;
  /** A letter mark's letter or a number mark's number; '' for shapes. */
  readonly text: string;
}

export interface ReviewNode {
  readonly id: number;
  /** Null for the start. */
  readonly parent: number | null;
  /** The move that leads here; null for the start (setup stones are part of the start). */
  readonly move: Move | null;
  /** In order: the first is the line stepping forward follows. */
  readonly children: ReadonlyArray<number>;
  /** Moves from the start: the trunk's node n is the game's move n. */
  readonly depth: number;
  /** One of the game's own moves, or the start. */
  readonly trunk: boolean;
  readonly note: string;
  readonly rating: Rating | null;
  readonly marks: ReadonlyArray<Mark>;
}

export interface Review {
  /** By id. The trunk's ids are the move numbers (0 is the start); tried moves come after. */
  readonly nodes: ReadonlyMap<number, ReviewNode>;
  /** The game's last move: the trunk runs from 0 to here. */
  readonly latest: number;
  readonly nextId: number;
}

/** A review with nothing added: the game's moves as the trunk. */
export function reviewOf(record: GameRecord): Review {
  return reviewOfMoves(record.moves.slice(record.setupMoves));
}

function reviewOfMoves(moves: ReadonlyArray<Move>): Review {
  const nodes = new Map<number, ReviewNode>();
  for (let depth = 0; depth <= moves.length; depth += 1) {
    nodes.set(depth, {
      id: depth,
      parent: depth === 0 ? null : depth - 1,
      move: depth === 0 ? null : (moves[depth - 1] ?? null),
      children: depth < moves.length ? [depth + 1] : [],
      depth,
      trunk: true,
      note: '',
      rating: null,
      marks: [],
    });
  }
  return { nodes, latest: moves.length, nextId: moves.length + 1 };
}

export function nodeOf(review: Review, id: number): ReviewNode {
  const node = review.nodes.get(id);
  if (!node) {
    throw new RangeError(`No move ${id} in the review.`);
  }
  return node;
}

export function parentOf(review: Review, node: ReviewNode): ReviewNode | null {
  return node.parent === null ? null : nodeOf(review, node.parent);
}

export function childrenOf(review: Review, node: ReviewNode): ReadonlyArray<ReviewNode> {
  return node.children.map(id => nodeOf(review, id));
}

/**
 * Where › goes: in the game, the game's next move (none after its last, even when moves were tried
 * there); in a variation, its first child.
 */
export function nextOf(review: Review, node: ReviewNode): ReviewNode | null {
  const first = node.children[0];
  if (first === undefined) {
    return null;
  }
  const child = nodeOf(review, first);
  return node.trunk && !child.trunk ? null : child;
}

/**
 * The moves after the node that start variations: in the game, every child but the game's own next
 * move; in a variation, every child but its first, which carries the variation on.
 */
export function variationsFrom(review: Review, node: ReviewNode): ReadonlyArray<ReviewNode> {
  const next = nextOf(review, node);
  return childrenOf(review, node).filter(child => child.id !== next?.id);
}

/** Whether lines leave the node: more than one child, or in the game, any move tried after it. */
export function branches(review: Review, node: ReviewNode): boolean {
  return variationsFrom(review, node).length > 0;
}

/** From the start to the node, both included. */
export function pathTo(review: Review, node: ReviewNode): ReadonlyArray<ReviewNode> {
  const path: Array<ReviewNode> = [];
  for (let at: ReviewNode | null = node; at; at = parentOf(review, at)) {
    path.push(at);
  }
  return path.reverse();
}

/** The color to play after the node: the other color from its move's, or at the start `first`, whoever plays the game's first move. */
export function colorAfter(node: ReviewNode, first: Color): Color {
  return node.move ? opponentOf(node.move.color) : first;
}

/** The game's move a variation leaves from: the node itself if it's in the game, else its nearest ancestor that is. */
export function branchPoint(review: Review, node: ReviewNode): ReviewNode {
  let at = node;
  while (!at.trunk) {
    at = parentOf(review, at) ?? at;
  }
  return at;
}

/** The end of the line from the node: its first child's first child, and so on. */
export function lineEnd(review: Review, node: ReviewNode): ReviewNode {
  let at = node;
  for (let next = nextOf(review, at); next; next = nextOf(review, at)) {
    at = next;
  }
  return at;
}

/**
 * The branching move the line switcher is about: the node if it branches, else (inside a
 * variation) the nearest move above that does. Null in the game away from a branch.
 */
export function forkOf(review: Review, node: ReviewNode): ReviewNode | null {
  if (branches(review, node)) {
    return node;
  }
  if (node.trunk) {
    return null;
  }
  for (let at = parentOf(review, node); at; at = parentOf(review, at)) {
    if (branches(review, at)) {
      return at;
    }
  }
  return null;
}

/** Which of the fork's lines the node is on (0 at the fork itself). */
export function lineIndex(review: Review, fork: ReviewNode, node: ReviewNode): number {
  let at = node;
  while (at.parent !== null && at.parent !== fork.id) {
    at = nodeOf(review, at.parent);
  }
  return at.parent === fork.id ? fork.children.indexOf(at.id) : 0;
}

/** The node `depth` moves into the fork's line `line` (following first children), or that line's end. */
export function sameDepth(review: Review, fork: ReviewNode, line: number, depth: number): ReviewNode {
  const start = fork.children[line];
  if (start === undefined) {
    return fork;
  }
  let at = nodeOf(review, start);
  for (let i = 1; i < depth; i += 1) {
    const next = nextOf(review, at);
    if (!next) {
      break;
    }
    at = next;
  }
  return at;
}

/** Moves along the line: forward follows first children, back goes to the parent. Stops at either end. */
export function stepped(review: Review, node: ReviewNode, by: number): ReviewNode {
  let at = node;
  for (let i = 0; i < Math.abs(by); i += 1) {
    const next = by > 0 ? nextOf(review, at) : parentOf(review, at);
    if (!next) {
      break;
    }
    at = next;
  }
  return at;
}

/** The child that plays this move, if the node has one. */
export function childPlaying(review: Review, node: ReviewNode, move: Move): ReviewNode | null {
  return (
    childrenOf(review, node).find(
      child => child.move?.color === move.color && (child.move.point === null ? move.point === null : move.point !== null && samePoint(child.move.point, move.point)),
    ) ?? null
  );
}

/** A review with a move added, and the move's node. */
export interface Added {
  readonly review: Review;
  readonly node: ReviewNode;
}

/** Adds a move after the node, as its last child: a new variation, or a move further along one. */
export function withMove(review: Review, parent: ReviewNode, move: Move): Added {
  const node: ReviewNode = { id: review.nextId, parent: parent.id, move, children: [], depth: parent.depth + 1, trunk: false, note: '', rating: null, marks: [] };
  const nodes = new Map(review.nodes);
  nodes.set(parent.id, { ...parent, children: [...parent.children, node.id] });
  nodes.set(node.id, node);
  return { review: { ...review, nodes, nextId: review.nextId + 1 }, node };
}

/** The note and rating on a move; an empty note and no rating take them off. */
export function withNote(review: Review, node: ReviewNode, note: string, rating: Rating | null): Review {
  const text = note.trim();
  if (text === node.note && rating === node.rating) {
    return review;
  }
  return replaced(review, { ...node, note: text, rating });
}

/**
 * Puts a mark on a point of the move, or takes it off (kind null). The same kind again takes it
 * off too. Letters and numbers go up by themselves: the next letter or number this move hasn't used.
 */
export function withMark(review: Review, node: ReviewNode, point: Point, kind: MarkKind | null): Review {
  const existing = node.marks.find(mark => samePoint(mark, point));
  const others = node.marks.filter(mark => !samePoint(mark, point));
  if (kind === null || existing?.kind === kind) {
    return existing ? replaced(review, { ...node, marks: others }) : review;
  }
  const mark: Mark = { x: point.x, y: point.y, kind, text: kind === 'letter' ? nextLetter(others) : kind === 'number' ? nextNumber(others) : '' };
  return replaced(review, { ...node, marks: [...others, mark] });
}

/** Takes a tried move and everything after it out of the tree. The game's own moves stay. */
export function withoutNode(review: Review, node: ReviewNode): Review {
  const parent = parentOf(review, node);
  if (node.trunk || !parent) {
    return review;
  }
  const nodes = new Map(review.nodes);
  nodes.set(parent.id, { ...parent, children: parent.children.filter(id => id !== node.id) });
  const gone = [node];
  for (let next = gone.pop(); next; next = gone.pop()) {
    nodes.delete(next.id);
    gone.push(...childrenOf(review, next));
  }
  return { ...review, nodes };
}

/** Every variation, nested ones included: each move that starts one (see variationsFrom). */
export function variations(review: Review): ReadonlyArray<ReviewNode> {
  return [...review.nodes.values()].flatMap(node => variationsFrom(review, node));
}

/** What the review holds beyond the game: variations, notes (a rating counts as one) and marks. */
export interface ReviewCounts {
  readonly variations: number;
  readonly notes: number;
  readonly marks: number;
}

export function reviewCounts(review: Review): ReviewCounts {
  let notes = 0;
  let marks = 0;
  for (const node of review.nodes.values()) {
    notes += node.note || node.rating ? 1 : 0;
    marks += node.marks.length;
  }
  return { variations: variations(review).length, notes, marks };
}

export function isEmptyReview(review: Review): boolean {
  const counts = reviewCounts(review);
  return counts.variations + counts.notes + counts.marks === 0;
}

/** Whether the review's trunk is this record's game, move for move (a saved review is checked before use). */
export function fitsRecord(review: Review, record: GameRecord): boolean {
  const moves = record.moves.slice(record.setupMoves);
  if (review.latest !== moves.length) {
    return false;
  }
  return moves.every((move, i) => {
    const node = review.nodes.get(i + 1);
    return node?.trunk === true && node.parent === i && sameMove(node.move, move) && nodeOf(review, i).children[0] === i + 1;
  });
}

/**
 * Where each move sits in a vertical tree: the game down column 0, each variation in the nearest
 * column to the right that's free over the rows it spans (from its branch point's row down to its
 * deepest move), nested ones further right.
 */
export function treeColumns(review: Review): ReadonlyMap<number, number> {
  const columns = new Map<number, number>();
  /** The rows each column has taken, as [first, last] spans. */
  const taken: Array<Array<readonly [number, number]>> = [];
  const free = (column: number, from: number, to: number): boolean => !(taken[column] ?? []).some(([a, b]) => from <= b && a <= to);
  const deepest = (node: ReviewNode): number => Math.max(node.depth, ...childrenOf(review, node).map(deepest));
  const place = (start: ReviewNode, column: number): void => {
    const line: Array<ReviewNode> = [];
    for (let at: ReviewNode | null = start; at; at = nextOf(review, at)) {
      line.push(at);
      columns.set(at.id, column);
    }
    (taken[column] ??= []).push([start.depth - 1, line.at(-1)?.depth ?? start.depth]);
    for (const node of line) {
      for (const child of variationsFrom(review, node)) {
        let to = column + 1;
        while (!free(to, child.depth - 1, deepest(child))) {
          to += 1;
        }
        place(child, to);
      }
    }
  };
  place(nodeOf(review, 0), 0);
  return columns;
}

// ─── Saving ──────────────────────────────────────────────────────────────────────────────────────

/**
 * A review as saved. Since version 2 it's sparse: the game's moves as text ("Bdd" a move, "W" a
 * pass, comma separated), and only the nodes the review added or changed: tried moves, and the
 * game's moves with a note, rating, marks or a variation after them. Version 1 saved every node.
 */
export type SavedReview = SavedReviewV1 | SavedReviewV2;

interface SavedReviewV1 {
  readonly version?: undefined;
  readonly latest: number;
  readonly nextId: number;
  readonly nodes: ReadonlyArray<ReviewNode>;
}

interface SavedReviewV2 {
  readonly version: 2;
  readonly game: string;
  readonly nextId: number;
  readonly nodes: ReadonlyArray<ReviewNode>;
}

export function savedReview(review: Review): SavedReviewV2 {
  const nodes = [...review.nodes.values()];
  const game = nodes
    .filter(node => node.trunk && node.move)
    .toSorted((a, b) => a.depth - b.depth)
    .map(node => (node.move ? moveText(node.move) : ''))
    .join(',');
  const changed = nodes.filter(node => !node.trunk || node.note || node.rating || node.marks.length > 0 || node.children.length > (node.depth < review.latest ? 1 : 0));
  return { version: 2, game, nextId: review.nextId, nodes: changed };
}

/** A saved review back, or null if it isn't one (a damaged save). */
export function reviewFromSaved(saved: SavedReview): Review | null {
  const list: ReadonlyArray<ReviewNode> | null = Array.isArray(saved.nodes) ? saved.nodes : null;
  if (!list || typeof saved.nextId !== 'number') {
    return null;
  }
  let base: Review;
  if (saved.version === 2) {
    const moves = typeof saved.game === 'string' && saved.game ? saved.game.split(',').map(moveFromText) : [];
    if (moves.some(move => move === null)) {
      return null;
    }
    base = reviewOfMoves(moves.filter(move => move !== null));
  } else if (typeof saved.latest === 'number') {
    base = { nodes: new Map(), latest: saved.latest, nextId: saved.nextId };
  } else {
    return null;
  }
  const nodes = new Map(base.nodes);
  for (const node of list) {
    nodes.set(node.id, node);
  }
  const all = [...nodes.values()];
  const sound = all.every(node => node.children.every(id => nodes.get(id)?.parent === node.id) && (node.parent === null || nodes.get(node.parent)?.children.includes(node.id)));
  return sound && nodes.has(0) ? { nodes, latest: base.latest, nextId: saved.nextId } : null;
}

const COORDS = 'abcdefghijklmnopqrs';

function moveText(move: Move): string {
  const color = move.color === 'black' ? 'B' : 'W';
  return move.point ? `${color}${COORDS[move.point.x]}${COORDS[move.point.y]}` : color;
}

function moveFromText(text: string): Move | null {
  const color = text[0] === 'B' ? 'black' : text[0] === 'W' ? 'white' : null;
  if (!color || (text.length !== 1 && text.length !== 3)) {
    return null;
  }
  if (text.length === 1) {
    return { color, point: null };
  }
  const x = COORDS.indexOf(text[1] ?? '');
  const y = COORDS.indexOf(text[2] ?? '');
  return x < 0 || y < 0 ? null : { color, point: { x, y } };
}

function replaced(review: Review, node: ReviewNode): Review {
  const nodes = new Map(review.nodes);
  nodes.set(node.id, node);
  return { ...review, nodes };
}

function sameMove(a: Move | null, b: Move): boolean {
  return a !== null && a.color === b.color && (a.point === null ? b.point === null : b.point !== null && samePoint(a.point, b.point));
}

/** Letters as Go diagrams use them: no I, which looks like a 1 or an l. */
const LETTERS = 'ABCDEFGHJKLMNOPQRSTUVWXYZ';

function nextLetter(marks: ReadonlyArray<Mark>): string {
  const used = new Set(marks.flatMap(mark => (mark.kind === 'letter' ? [mark.text] : [])));
  return [...LETTERS].find(letter => !used.has(letter)) ?? String(used.size + 1);
}

function nextNumber(marks: ReadonlyArray<Mark>): string {
  const used = new Set(marks.flatMap(mark => (mark.kind === 'number' ? [mark.text] : [])));
  let n = 1;
  while (used.has(String(n))) {
    n += 1;
  }
  return String(n);
}
