// What a game record means on the board: the stones, whether a move is legal, which stones form a
// group, the territory while scoring. Goban's game functions do the work. They are pure and don't
// touch the DOM, so this runs anywhere. OGS remains the authority on legality; checking here only
// lets the app say "ko" or "occupied" at once instead of waiting for the server to refuse.
import { labelPoint, markGroup, markPoint, newGame, pass, play, resumePlay, saveSgf, setMode } from '@kiranpg/goban';
import type { Game, Result, Shape } from '@kiranpg/goban';
import { opponentOf, samePoint } from './game-record.ts';
import type { Color, GameRecord, Move, Point, Stone } from './game-record.ts';

/** The board as it stands after every move of a record. */
export interface Position {
  readonly size: number;
  readonly stones: ReadonlyArray<Stone>;
  /** The last stone played, for the marker on it. Null after a pass or before any move. */
  readonly lastStone: Point | null;
  /** While scoring and after: the empty points each side surrounds, and the stones marked dead. */
  readonly territory: Readonly<Record<Color, ReadonlyArray<Point>>>;
  readonly deadStones: ReadonlyArray<Point>;
  /** Stones each side has captured. */
  readonly captures: Readonly<Record<Color, number>>;
}

export type Legality = { readonly legal: true } | { readonly legal: false; readonly reason: string };

/** The boards Goban draws. OGS has other sizes, which this app shows a message for. */
export function isSupportedSize(size: number): boolean {
  return size === 9 || size === 13 || size === 19;
}

/** A local game without a server-side SGF, as in the landing page demo. */
export function gameSgf(record: GameRecord): string {
  return saveSgf(replay(record));
}

/**
 * The position at the end of the record, or of the record plus one more move (a preview).
 * Throws for a record the rules can't replay, which only a broken record from the server could be.
 */
export function positionOf(record: GameRecord, preview: Point | null = null): Position {
  return describe(record, gobanGameOf(record, preview));
}

/** The count while scoring, or null at other times: each side's points, komi included. */
export function scoreOf(record: GameRecord): Readonly<Record<Color, number>> | null {
  if (record.phase !== 'scoring') {
    return null;
  }
  const score = gobanGameOf(record, null).score;
  return score && score.black !== null && score.white !== null ? { black: score.black, white: score.white } : null;
}

/** Whether the color to move could play at the point. */
export function legalityOf(record: GameRecord, point: Point): Legality {
  const result = play(turnTo(replay(record), record.nextColor), point);
  return result.ok ? { legal: true } : { legal: false, reason: result.error.message };
}

/** The stones of the group at the point, or an empty list for an empty point. */
export function groupAt(record: GameRecord, point: Point): ReadonlyArray<Point> {
  const position = gobanGameOf(record, null);
  const stone = position.stones.find(s => samePoint(s, point));
  if (!stone) {
    return [];
  }
  // Flood fill over same-colored neighbours.
  const byKey = new Map(position.stones.map(s => [key(s), s]));
  const group: Array<Point> = [];
  const seen = new Set<string>([key(stone)]);
  const queue: Array<Point> = [stone];
  for (let next = queue.pop(); next; next = queue.pop()) {
    group.push({ x: next.x, y: next.y });
    for (const neighbour of neighboursOf(next)) {
      const found = byKey.get(key(neighbour));
      if (found?.color === stone.color && !seen.has(key(found))) {
        seen.add(key(found));
        queue.push(found);
      }
    }
  }
  return group;
}

/** A mark for Goban to draw on a point: a shape, or text (a letter, a number, a variation's move number). */
export interface BoardMark {
  readonly x: number;
  readonly y: number;
  readonly kind: 'triangle' | 'square' | 'circle' | 'cross' | 'label';
  /** A label's text; '' for shapes. */
  readonly text: string;
}

/**
 * The record as a Goban game value, for a renderer that draws with Goban: the moves, then the
 * preview if any, then dead stones marked while scoring, then the marks to draw on the board.
 */
export function gobanGameOf(record: GameRecord, preview: Point | null, marks: ReadonlyArray<BoardMark> = []): Game {
  let game = replay(record);
  if (preview) {
    game = mustSucceed(play(turnTo(game, record.nextColor), preview), 'preview');
  }
  if (game.phase === 'scoring') {
    for (const point of record.deadStones) {
      const status = game.score?.groups.find(group => group.stones.some(p => samePoint(p, point)))?.status;
      if (status !== undefined && status !== 'dead') {
        game = mustSucceed(markGroup(game, point, 'dead'), 'mark dead stones');
      }
    }
  }
  if (marks.length > 0) {
    // Goban keeps marks in review mode only. It's only drawn: the board never plays in it.
    game = mustSucceed(setMode(game, 'review'), 'show marks');
    for (const mark of marks) {
      const point = { x: mark.x, y: mark.y };
      game = mustSucceed(mark.kind === 'label' ? labelPoint(game, point, mark.text) : markPoint(game, point, mark.kind satisfies Shape), 'mark a point');
    }
  }
  return game;
}

/**
 * The record with one more move, for trying moves out in a finished game's review: a record in
 * play that goes on from this one, or why the move can't be played there. The game's result and
 * scoring don't carry over. Replayed from this record's position, so a line of tried moves costs
 * a move each, not a whole game each.
 */
export function withPlayed(record: GameRecord, move: Move): { readonly ok: true; readonly record: GameRecord } | { readonly ok: false; readonly reason: string } {
  const before = replay(record);
  const playing = before.phase === 'scoring' ? mustSucceed(resumePlay(before), 'resume play') : before;
  const ready = turnTo(playing, move.color);
  const result = move.point ? play(ready, move.point) : pass(ready);
  if (!result.ok) {
    return { ok: false, reason: result.error.message };
  }
  const next: GameRecord = {
    ...record,
    moves: [...record.moves, move],
    phase: 'playing',
    deadStones: [],
    result: null,
    nextColor: opponentOf(move.color),
  };
  replayed.set(next, matchPhase(result.game, next));
  return { ok: true, record: next };
}

// Records never change, so each is replayed once.
const replayed = new WeakMap<GameRecord, Game>();

function replay(record: GameRecord): Game {
  const cached = replayed.get(record);
  if (cached) {
    return cached;
  }
  if (!isSupportedSize(record.size)) {
    throw new RangeError(`Goban can't show a ${record.size}×${record.size} board.`);
  }
  let game = newGame({ size: record.size as 9 | 13 | 19, rules: record.scoring === 'territory' ? 'japanese' : 'chinese', komi: record.komi, mode: 'play' });
  for (const move of record.moves) {
    game = playMove(game, move);
  }
  game = matchPhase(game, record);
  replayed.set(record, game);
  return game;
}

/**
 * Goban alternates colors, but a record can have one color place several stones in a row (setup
 * and handicap stones). A pass for the other color goes in between, which leaves the stones as
 * they should be.
 */
function playMove(game: Game, move: Move): Game {
  // Moves after two passes mean the players resumed play instead of scoring.
  const playing = game.phase === 'scoring' ? mustSucceed(resumePlay(game), 'resume play') : game;
  const ready = turnTo(playing, move.color);
  return move.point ? mustSucceed(play(ready, move.point), 'replay a move') : mustSucceed(pass(ready), 'replay a pass');
}

/**
 * Goban works out scoring from the moves (two passes in a row); the record has the server's word
 * for it. Where they differ, after play resumed from scoring, the replay follows the record.
 */
function matchPhase(game: Game, record: GameRecord): Game {
  let matched = game;
  if (record.phase === 'playing' && matched.phase === 'scoring') {
    matched = mustSucceed(resumePlay(matched), 'resume play');
  }
  // At most two passes reach scoring.
  for (let i = 0; i < 2 && record.phase === 'scoring' && matched.phase === 'playing'; i += 1) {
    matched = mustSucceed(pass(matched), 'start scoring');
  }
  return matched;
}

function turnTo(game: Game, color: Color): Game {
  return game.toPlay === color ? game : mustSucceed(pass(game), 'hand the turn over');
}

function describe(record: GameRecord, game: Game): Position {
  const lastMove = game.lastMove;
  const groups = game.score?.groups ?? [];
  return {
    size: record.size,
    stones: game.stones.map(s => ({ x: s.x, y: s.y, color: s.color })),
    lastStone: lastMove?.kind === 'play' ? { x: lastMove.point.x, y: lastMove.point.y } : null,
    territory: {
      black: (game.score?.territory.black ?? []).map(p => ({ x: p.x, y: p.y })),
      white: (game.score?.territory.white ?? []).map(p => ({ x: p.x, y: p.y })),
    },
    deadStones: groups.filter(group => group.status === 'dead').flatMap(group => group.stones.map(p => ({ x: p.x, y: p.y }))),
    captures: { black: game.prisoners.black, white: game.prisoners.white },
  };
}

function mustSucceed(result: Result, what: string): Game {
  if (!result.ok) {
    throw new Error(`Could not ${what}: ${result.error.message}`);
  }
  return result.game;
}

function key(point: Point): string {
  return `${point.x},${point.y}`;
}

function neighboursOf(point: Point): Array<Point> {
  return [
    { x: point.x - 1, y: point.y },
    { x: point.x + 1, y: point.y },
    { x: point.x, y: point.y - 1 },
    { x: point.x, y: point.y + 1 },
  ];
}
