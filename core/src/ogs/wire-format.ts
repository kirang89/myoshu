// OGS's message formats, and their translation to and from the app's own types. This is the only
// file that knows how OGS encodes points ("pd"), passes (".."), handicaps and clocks; nothing
// outside src/ogs/ sees these shapes.
import { opponentOf } from '../game/game-record.ts';
import type { Color, GameRecord, GameResult, GameSummary, Move, Phase, Point, ScoringMethod } from '../game/game-record.ts';
import type { GameClock, PlayerTime } from '../game/clock.ts';

// ─── Points ──────────────────────────────────────────────────────────────────────────────────────

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
export const PASS_MOVE = '..';

export function encodePoint(point: Point): string {
  return `${LETTERS[point.x]}${LETTERS[point.y]}`;
}

export function encodePoints(points: ReadonlyArray<Point>): string {
  return points.map(encodePoint).join('');
}

/** Letter pairs to points. Passes ('..') and anything else that isn't a point are skipped. */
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

// ─── Games ───────────────────────────────────────────────────────────────────────────────────────

/** A move as OGS packs it: [x, y, milliseconds taken, ...]. A pass is [-1, -1]. */
export type WireMove = [number, number, ...Array<unknown>];

export type WirePhase = 'play' | 'stone removal' | 'finished';

/** The parts of game/:id/gamedata this app reads. */
export interface WireGameData {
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
  moves: Array<WireMove>;
  phase: WirePhase;
  black_player_id: number;
  white_player_id: number;
  players: { black: { id: number; username: string }; white: { id: number; username: string } };
  removed?: string;
  winner?: number | string;
  outcome?: string;
}

/** Why a game can't be shown, or null if it can. */
export function unsupportedReason(data: WireGameData): string | null {
  return data.width === data.height ? null : `This app shows square boards; this game is ${data.width}×${data.height}.`;
}

/**
 * gamedata as a record. Colors follow OGS's own engine (GobanEngine): setup stones come first;
 * with free handicap placement Black plays the first `handicap` moves, and passes during that
 * placement, which old games contain, don't count.
 */
export function recordFromGameData(data: WireGameData): GameRecord {
  const moves: Array<Move> = [];
  for (const point of decodePoints(data.initial_state?.black ?? '')) {
    moves.push({ color: 'black', point });
  }
  for (const point of decodePoints(data.initial_state?.white ?? '')) {
    moves.push({ color: 'white', point });
  }
  const setupMoves = moves.length;

  const handicap = data.free_handicap_placement ? (data.handicap ?? 0) : 0;
  let color: Color = data.initial_player ?? 'black';
  let played = 0;
  for (const [x, y] of data.moves) {
    const handicapLeft = Math.max(0, handicap - played);
    if (x < 0 && handicapLeft > 0) {
      continue;
    }
    moves.push({ color, point: x < 0 ? null : { x, y } });
    if (handicapLeft < 2) {
      color = opponentOf(color);
    }
    played += 1;
  }

  return {
    id: data.game_id,
    name: data.game_name ?? '',
    size: data.width,
    komi: data.komi,
    scoring: scoringFor(data.rules),
    players: {
      black: { id: data.players.black.id, name: data.players.black.username },
      white: { id: data.players.white.id, name: data.players.white.username },
    },
    moves,
    setupMoves,
    phase: phaseFrom(data.phase),
    deadStones: decodePoints(data.removed ?? ''),
    nextColor: color,
    result: data.phase === 'finished' ? resultFrom(data, data.winner, data.outcome) : null,
  };
}

/** Japanese and Korean rules count territory; the others OGS offers count area. */
export function scoringFor(rules: string): ScoringMethod {
  return ['japanese', 'korean'].includes(rules.toLowerCase()) ? 'territory' : 'area';
}

export function phaseFrom(phase: WirePhase): Phase {
  return phase === 'play' ? 'playing' : phase === 'stone removal' ? 'scoring' : 'finished';
}

export function resultFrom(data: Pick<WireGameData, 'black_player_id' | 'white_player_id'>, winner: number | string | undefined, outcome: string | undefined): GameResult {
  const winnerColor: Color | null =
    winner === 'black' || winner === data.black_player_id ? 'black' : winner === 'white' || winner === data.white_player_id ? 'white' : null;
  return { winner: winnerColor, reason: outcome ?? '' };
}

// ─── Clocks ──────────────────────────────────────────────────────────────────────────────────────

/** A player's time in game/:id/clock. A bare number is simple (per-move) time. Seconds. */
type WireTime =
  | number
  | { thinking_time?: number; periods?: number; period_time?: number; moves_left?: number; block_time?: number };

export interface WireClock {
  current_player: number;
  black_player_id: number;
  white_player_id: number;
  last_move: number;
  expiration?: number;
  paused_since?: number;
  pause?: { paused?: boolean };
  black_time?: WireTime;
  white_time?: WireTime;
}

export function clockFrom(clock: WireClock): GameClock {
  const paused = clock.pause?.paused === true || clock.paused_since !== undefined;
  const running: Color | null = paused ? null : clock.current_player === clock.black_player_id ? 'black' : 'white';
  const timeOf = (color: Color, time: WireTime | undefined): PlayerTime | null => {
    if (time === undefined) {
      return null;
    }
    if (typeof time === 'number') {
      // Simple time: for the player to move, the expiration says how long the move may take.
      const seconds = running === color && clock.expiration !== undefined ? (clock.expiration - clock.last_move) / 1000 : time;
      return { system: 'per-move', seconds };
    }
    const seconds = time.thinking_time ?? 0;
    if (time.periods !== undefined && time.period_time !== undefined) {
      return { system: 'byo-yomi', seconds, periods: time.periods, periodSeconds: time.period_time };
    }
    if (time.block_time !== undefined) {
      return { system: 'canadian', seconds, blockSeconds: time.block_time, blockMoves: time.moves_left ?? 0 };
    }
    return { system: 'main', seconds };
  };
  return {
    running,
    startedAt: clock.last_move,
    times: { black: timeOf('black', clock.black_time), white: timeOf('white', clock.white_time) },
  };
}

// ─── Game lists ──────────────────────────────────────────────────────────────────────────────────

/** One of my games, as /api/v1/ui/overview and the socket's active_game describe it. */
export interface WireActiveGame {
  id: number;
  name?: string;
  width: number;
  height: number;
  phase?: string;
  player_to_move?: number;
  black: { id: number; username: string };
  white: { id: number; username: string };
  json?: { phase?: string; player_to_move?: number; clock?: { current_player?: number } };
}

export function summaryFrom(game: WireActiveGame): GameSummary {
  const phase = game.phase ?? game.json?.phase ?? 'play';
  return {
    id: game.id,
    name: game.name ?? '',
    size: game.width,
    players: {
      black: { id: game.black.id, name: game.black.username },
      white: { id: game.white.id, name: game.white.username },
    },
    phase: phase === 'stone removal' ? 'scoring' : phase === 'finished' ? 'finished' : 'playing',
    playerToMove: game.player_to_move ?? game.json?.clock?.current_player ?? game.json?.player_to_move ?? null,
  };
}
