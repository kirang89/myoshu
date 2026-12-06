// A stand-in for OGS: an account whose connection opens one game, served by a small simulation
// that applies commands the way the server would (checking them with Goban's rules) and sends
// back whole records. Shared by the unit tests and the property tests.
import { markGroup, newGame, pass, play, resumePlay } from '@kiranpg/goban';
import type { Game } from '@kiranpg/goban';
import type { Account } from '../../src/account.ts';
import type { GameClock } from '../../src/game/clock.ts';
import { opponentOf } from '../../src/game/game-record.ts';
import type { Color, GameRecord, GameSummary, Move, Player, Point } from '../../src/game/game-record.ts';
import type { GameChannel, GameUpdate, OgsConnection } from '../../src/ogs/connection.ts';

export const ME: Player = { id: 1, name: 'me' };
export const THEM: Player = { id: 2, name: 'them' };

export function recordOf(moves: ReadonlyArray<Move>, overrides: Partial<GameRecord> = {}): GameRecord {
  const last = moves.at(-1);
  return {
    id: 100,
    name: 'test',
    size: 9,
    komi: 6.5,
    scoring: 'territory',
    players: { black: ME, white: THEM },
    moves,
    setupMoves: 0,
    phase: 'playing',
    deadStones: [],
    nextColor: last ? opponentOf(last.color) : 'black',
    result: null,
    ...overrides,
  };
}

/** Lets pending promise callbacks (the screen's sign-in) run. */
export function settle(): Promise<void> {
  return new Promise(resolve => {
    setImmediate(resolve);
  });
}

export interface FakeServer {
  readonly account: Account;
  readonly record: () => GameRecord;
  /** Commands the server refused. A correct client never sends one. */
  readonly refused: Array<string>;
  /** Plays for the opponent, if it's their move: at `preferred` if that's legal, else a pass. */
  opponentMoves(preferred: Point): void;
  /** Passes for the opponent, if it's their move. */
  opponentPasses(): void;
  sendClock(clock: GameClock): void;
  sendRecord(record: GameRecord): void;
}

/** A server with one game in it, where I play `myColor`. */
export function fakeServer(start: GameRecord, options: { games?: Array<GameSummary> } = {}): FakeServer {
  let record = start;
  let listener: ((update: GameUpdate) => void) | null = null;
  const refused: Array<string> = [];

  const publish = (next: GameRecord): void => {
    record = next;
    listener?.({ kind: 'record', record });
  };

  const moveBy = (color: Color, point: Point | null): void => {
    if (record.phase !== 'playing' || record.nextColor !== color) {
      refused.push(`${color} moved out of turn`);
      return;
    }
    const game = gameOf(record);
    const result = point ? play(game, point) : pass(game);
    if (!result.ok) {
      refused.push(`illegal ${color} move: ${result.error.code}`);
      return;
    }
    const moves = [...record.moves, { color, point }];
    const lastTwoPassed = moves.length >= 2 && moves.at(-1)?.point === null && moves.at(-2)?.point === null;
    publish({ ...record, moves, nextColor: opponentOf(color), phase: lastTwoPassed ? 'scoring' : 'playing' });
  };

  const myColor: Color = record.players.black.id === ME.id ? 'black' : 'white';

  const channel: GameChannel = {
    play: point => moveBy(myColor, point),
    pass: () => moveBy(myColor, null),
    resign() {
      if (record.phase !== 'playing') {
        refused.push('resigned outside play');
        return;
      }
      publish({ ...record, phase: 'finished', result: { winner: opponentOf(myColor), reason: 'Resignation' } });
    },
    markStones(points, dead) {
      if (record.phase !== 'scoring') {
        refused.push('marked stones outside scoring');
        return;
      }
      const marked = new Map(record.deadStones.map(p => [pointKey(p), p]));
      for (const point of points) {
        if (dead) {
          marked.set(pointKey(point), point);
        } else {
          marked.delete(pointKey(point));
        }
      }
      // Check that the marks make sense to the rules, as the server's scoring would.
      let game = gameOf(record);
      for (const point of marked.values()) {
        const result = markGroup(game, point, 'dead');
        if (!result.ok) {
          refused.push(`bad mark: ${result.error.code}`);
          return;
        }
        game = result.game;
      }
      publish({ ...record, deadStones: [...marked.values()] });
    },
    acceptScore() {
      if (record.phase !== 'scoring') {
        refused.push('accepted outside scoring');
        return;
      }
      publish({ ...record, phase: 'finished', result: { winner: 'white', reason: '0.5 points' } });
    },
    resumePlay() {
      if (record.phase !== 'scoring') {
        refused.push('resumed outside scoring');
        return;
      }
      publish({ ...record, phase: 'playing', deadStones: [] });
    },
    close() {
      listener = null;
    },
  };

  const connection: OgsConnection = {
    me: ME,
    activeGames: () => Promise.resolve(options.games ?? []),
    watchActiveGames: () => () => {},
    openGame(_gameId, onUpdate) {
      listener = onUpdate;
      // The server answers game/connect with the whole game.
      queueMicrotask(() => listener?.({ kind: 'record', record }));
      return channel;
    },
    serverNow: () => 0,
    close() {},
  };

  return {
    account: { hasToken: () => true, connection: () => Promise.resolve(connection), useToken: () => Promise.resolve(ME) },
    record: () => record,
    refused,
    opponentMoves(preferred) {
      const color = opponentOf(myColor);
      if (record.phase !== 'playing' || record.nextColor !== color) {
        return;
      }
      const legal = play(gameOf(record), preferred).ok;
      moveBy(color, legal ? preferred : null);
    },
    opponentPasses() {
      const color = opponentOf(myColor);
      if (record.phase === 'playing' && record.nextColor === color) {
        moveBy(color, null);
      }
    },
    sendClock: clock => listener?.({ kind: 'clock', clock }),
    sendRecord: publish,
  };
}

/** The record played out with Goban, which checks every move as the server would. */
function gameOf(r: GameRecord): Game {
  let game = newGame({ size: r.size as 9, rules: 'japanese', komi: r.komi });
  for (const move of r.moves) {
    if (game.phase === 'scoring') {
      game = unwrap(resumePlay(game));
    }
    if (game.toPlay !== move.color) {
      game = unwrap(pass(game));
    }
    game = unwrap(move.point ? play(game, move.point) : pass(game));
  }
  if (game.phase === 'scoring' && r.phase === 'playing') {
    return unwrap(resumePlay(game));
  }
  // This server starts scoring whenever the last two moves are passes, even straight after play
  // resumed; Goban needs two fresh passes, so add them to check marks against.
  while (r.phase === 'scoring' && game.phase === 'playing') {
    game = unwrap(pass(game));
  }
  return game;
}

function pointKey(p: Point): string {
  return `${p.x},${p.y}`;
}

function unwrap(result: ReturnType<typeof play>): Game {
  if (!result.ok) {
    throw new Error(result.error.message);
  }
  return result.game;
}
