// Turns OGS game data into a Goban game. OGS decides what is legal, so this only replays what the
// server sent: setup stones, then the moves, then (while scoring) the stones marked dead.
import { markGroup, newGame, pass, play } from '@kiranpg/goban';
import type { Color, Game, Point, Result, Rules, Size } from '@kiranpg/goban';

/** A move as OGS packs it: [x, y, milliseconds taken, ...]. A pass is [-1, -1]. */
export type OgsMove = [number, number, ...Array<unknown>];

export type OgsPhase = 'play' | 'stone removal' | 'finished';

/** The parts of OGS's gamedata this app reads. */
export interface OgsGameData {
  game_id: number;
  game_name?: string;
  width: number;
  height: number;
  rules: string;
  komi: number;
  handicap?: number;
  free_handicap_placement?: boolean;
  initial_player?: Color;
  initial_state?: { black?: string; white?: string };
  moves: Array<OgsMove>;
  phase: OgsPhase;
  black_player_id: number;
  white_player_id: number;
  players: { black: { id: number; username: string }; white: { id: number; username: string } };
  /** Stones marked dead while scoring, as letter pairs. */
  removed?: string;
  winner?: number | string;
  outcome?: string;
}

export const PASS = '..';
const LETTERS = 'abcdefghijklmnopqrstuvwxyz';

export function encodePoint(point: Point): string {
  return `${LETTERS[point.x]}${LETTERS[point.y]}`;
}

export function encodePoints(points: ReadonlyArray<Point>): string {
  return points.map(encodePoint).join('');
}

/** Letter pairs to points, skipping passes ('..'). */
export function decodePoints(text: string): Array<Point> {
  const points: Array<Point> = [];
  for (let i = 0; i + 1 < text.length; i += 2) {
    const x = LETTERS.indexOf(text.charAt(i));
    const y = LETTERS.indexOf(text.charAt(i + 1));
    if (x >= 0 && y >= 0) {
      points.push({ x, y });
    }
  }
  return points;
}

/** Japanese and Korean count territory; the other rule sets OGS has count area. */
export function rulesFor(ogsRules: string): Rules {
  return ['japanese', 'korean'].includes(ogsRules.toLowerCase()) ? 'japanese' : 'chinese';
}

export type Conversion = { ok: true; game: Game } | { ok: false; reason: string };

function must(result: Result, what: string): Game {
  if (!result.ok) {
    throw new Error(`${what}: ${result.error.message}`);
  }
  return result.game;
}

/**
 * Plays a stone (or a pass, with null) as the given color. Goban alternates colors, so when the
 * other color is to play, it passes for them first. That is how setup stones and handicap stones,
 * which one color places several of in a row, fit Goban's game.
 */
function playAs(game: Game, color: Color, point: Point | null): Game {
  let current = game;
  if (current.toPlay !== color) {
    current = must(pass(current), 'Turn the move over');
  }
  return point ? must(play(current, point), `Play ${encodePoint(point)}`) : must(pass(current), 'Pass');
}

function isSize(n: number): n is Size {
  return n === 9 || n === 13 || n === 19;
}

export function toGame(data: OgsGameData): Conversion {
  const size = data.width;
  if (data.width !== data.height || !isSize(size)) {
    return { ok: false, reason: `Goban shows 9×9, 13×13 and 19×19 boards. This game is ${data.width}×${data.height}.` };
  }
  try {
    let game = newGame({ size, rules: rulesFor(data.rules), komi: data.komi, mode: 'play' });

    for (const point of decodePoints(data.initial_state?.black ?? '')) {
      game = playAs(game, 'black', point);
    }
    for (const point of decodePoints(data.initial_state?.white ?? '')) {
      game = playAs(game, 'white', point);
    }
    const first: Color = data.initial_player ?? 'black';
    if (game.toPlay !== first) {
      game = must(pass(game), 'Hand the first move over');
    }

    // As OGS's GobanEngine does: with free handicap placement Black plays the first `handicap`
    // moves, and old games may hold passes during placement that don't count.
    const handicap = data.free_handicap_placement ? (data.handicap ?? 0) : 0;
    let color = first;
    let played = 0;
    for (const [x, y] of data.moves) {
      const handicapLeft = Math.max(0, handicap - played);
      if (x < 0 && handicapLeft > 0) {
        continue;
      }
      game = playAs(game, color, x < 0 ? null : { x, y });
      if (handicapLeft < 2) {
        color = color === 'black' ? 'white' : 'black';
      }
      played += 1;
    }

    if (game.phase === 'scoring' && data.removed) {
      game = withRemoved(game, data.removed);
    }
    return { ok: true, game };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

/** Marks dead every group that has a stone in `removed`. Points without stones (dame) are skipped. */
export function withRemoved(game: Game, removed: string): Game {
  let current = game;
  for (const point of decodePoints(removed)) {
    const group = groupAt(current, point);
    if (group && group.status !== 'dead') {
      current = must(markGroup(current, point, 'dead'), 'Mark a dead group');
    }
  }
  return current;
}

export function groupAt(game: Game, point: Point): { stones: ReadonlyArray<Point>; status: string } | undefined {
  return game.score?.groups.find(group => group.stones.some(p => p.x === point.x && p.y === point.y));
}

export function colorOf(data: OgsGameData, playerId: number): Color | null {
  if (data.black_player_id === playerId) {
    return 'black';
  }
  return data.white_player_id === playerId ? 'white' : null;
}
