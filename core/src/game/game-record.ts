// The words the rest of the app uses for a game of Go. Nothing here knows about OGS's formats or
// about Goban: the OGS adapter translates into these types, and rules.ts works out positions.

export type Color = 'black' | 'white';

export function opponentOf(color: Color): Color {
  return color === 'black' ? 'white' : 'black';
}

/** An intersection, counted from the top-left corner, starting at 0. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

export function samePoint(a: Point, b: Point): boolean {
  return a.x === b.x && a.y === b.y;
}

export interface Stone extends Point {
  readonly color: Color;
}

/**
 * A stone placed, or a pass (point null), by one color. Setup and handicap stones are moves too,
 * placed before the game proper, so a whole game is one list and each entry says whose it is.
 */
export interface Move {
  readonly color: Color;
  readonly point: Point | null;
}

export interface Player {
  readonly id: number;
  readonly name: string;
}

/** Territory counting (Japanese, Korean) or area counting (Chinese, AGA and the rest). */
export type ScoringMethod = 'territory' | 'area';

/** 'scoring' is the stone removal phase after two passes, while the players agree on dead stones. */
export type Phase = 'playing' | 'scoring' | 'finished';

export interface GameResult {
  /** Null when the server reports no winner, such as for an annulled game. */
  readonly winner: Color | null;
  /** As OGS words it: 'Resignation', 'Timeout', '3.5 points'… */
  readonly reason: string;
  /** When the game ended, in ms since the epoch; null if the server didn't say. */
  readonly ended: number | null;
}

/** Everything known about a game, at one moment. Records are never changed; a new event makes a new record. */
export interface GameRecord {
  readonly id: number;
  readonly name: string;
  /** The board is size × size. */
  readonly size: number;
  readonly komi: number;
  readonly scoring: ScoringMethod;
  readonly players: Readonly<Record<Color, Player>>;
  /** Setup stones first (setupMoves of them), then the game's moves in order. */
  readonly moves: ReadonlyArray<Move>;
  readonly setupMoves: number;
  readonly phase: Phase;
  /** Stones marked dead while scoring, and in a game finished by scoring. */
  readonly deadStones: ReadonlyArray<Point>;
  /** The color whose turn it is once every move is played. */
  readonly nextColor: Color;
  readonly result: GameResult | null;
}

/** A game in the list of my games: enough to show it and say whose move it is. */
export interface GameSummary {
  readonly id: number;
  readonly name: string;
  readonly size: number;
  readonly players: Readonly<Record<Color, Player>>;
  readonly phase: Phase;
  /** The id of the player to move; null if the server didn't say. */
  readonly playerToMove: number | null;
  /** How many moves have been played. */
  readonly moveNumber: number;
  /** When the player to move runs out of time, server time in ms; null if the server didn't say. */
  readonly clockExpiration: number | null;
  /** The clocks are stopped: a weekend, a vacation or a player's pause. */
  readonly paused: boolean;
}

/** One of my finished games, as OGS lists them: who played, how it ended and when. */
export interface FinishedGame {
  readonly id: number;
  readonly width: number;
  readonly height: number;
  readonly players: Readonly<Record<Color, Player>>;
  /** The winner is null for an annulled game, which counts for no one. */
  readonly result: GameResult;
  readonly annulled: boolean;
}

/** A page of finished games, newest first, and whether older ones follow. */
export interface FinishedGamesPage {
  readonly games: ReadonlyArray<FinishedGame>;
  readonly more: boolean;
  /** How many finished games there are in all, on every page; null if the server didn't say. */
  readonly total: number | null;
}

export function colorOfPlayer(record: GameRecord, playerId: number): Color | null {
  if (record.players.black.id === playerId) {
    return 'black';
  }
  return record.players.white.id === playerId ? 'white' : null;
}

/** Moves played in the game proper, not counting setup stones. */
export function moveNumber(record: GameRecord): number {
  return record.moves.length - record.setupMoves;
}

/**
 * The record as it stood after move `move` (setup stones always included), for looking back
 * through a game. The whole record from its last move on. Earlier positions are always in play:
 * the scoring and result of the whole game don't apply to them.
 */
export function recordUpTo(record: GameRecord, move: number): GameRecord {
  if (move >= moveNumber(record)) {
    return record;
  }
  const end = record.setupMoves + Math.max(0, move);
  return {
    ...record,
    moves: record.moves.slice(0, end),
    phase: 'playing',
    deadStones: [],
    result: null,
    // Whoever played the move that came next.
    nextColor: record.moves[end]?.color ?? record.nextColor,
  };
}
