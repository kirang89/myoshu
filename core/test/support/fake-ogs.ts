// A stand-in for OGS: an account whose connection opens one game, served by a small simulation
// that applies commands the way the server would (checking them with Goban's rules) and sends
// back whole records, plus a list of open challenges to accept, post and withdraw. Shared by the
// unit tests and the property tests.
import { markGroup, newGame, pass, play, resumePlay } from '@kiranpg/goban';
import type { Game } from '@kiranpg/goban';
import type { Account } from '../../src/account.ts';
import { AUTOMATIC_HANDICAP } from '../../src/game/challenge.ts';
import type { NewChallenge, OpenChallenge } from '../../src/game/challenge.ts';
import type { GameClock } from '../../src/game/clock.ts';
import { opponentOf } from '../../src/game/game-record.ts';
import type { Color, FinishedGame, GameRecord, GameSummary, Move, Player, Point } from '../../src/game/game-record.ts';
import { OgsRequestError } from '../../src/ogs/connection.ts';
import type { GameChannel, GameUpdate, OgsConnection } from '../../src/ogs/connection.ts';

export const ME: Player = { id: 1, name: 'me' };
export const THEM: Player = { id: 2, name: 'them' };
/** My rank on the fake server: 5k. */
export const MY_RANK = 25;

/** An open correspondence challenge by THEM that I can accept, changed by `overrides`. */
export function openChallenge(id: number, overrides: Partial<OpenChallenge> = {}): OpenChallenge {
  return {
    id,
    gameId: 1000 + id,
    name: 'Friendly Match',
    creator: THEM,
    creatorRank: 26,
    creatorPro: false,
    minRank: 0,
    maxRank: 38,
    width: 19,
    height: 19,
    ranked: true,
    handicap: AUTOMATIC_HANDICAP,
    komi: null,
    rules: 'japanese',
    creatorColor: 'automatic',
    time: { system: 'fischer', initialTime: 3 * 86_400, increment: 86_400, maxTime: 7 * 86_400 },
    correspondence: true,
    teams: false,
    inviteOnly: false,
    ...overrides,
  };
}

/** A finished game of mine against THEM, ended `daysAgo` days before `now`, changed by `overrides`. */
export function finishedGame(id: number, now: number, daysAgo: number, overrides: Partial<FinishedGame> = {}): FinishedGame {
  return {
    id,
    width: 19,
    height: 19,
    players: { black: ME, white: THEM },
    result: { winner: 'black', reason: 'Resignation', ended: now - daysAgo * 86_400_000 },
    annulled: false,
    ...overrides,
  };
}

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
  /** Replaces the open challenges, as the seek graph would announce. */
  setOpenChallenges(challenges: ReadonlyArray<OpenChallenge>): void;
  /** Challenge requests the server took: "accept 5", "withdraw 5". */
  readonly requests: Array<string>;
  /** Challenges posted, in order. */
  readonly created: Array<NewChallenge>;
  /** Refuses the next challenge request with this message, as OGS would. */
  refuseNext(message: string): void;
}

/** A server with one game in it, where I play `myColor`. */
export function fakeServer(
  start: GameRecord,
  options: { games?: Array<GameSummary>; challenges?: ReadonlyArray<OpenChallenge>; finished?: ReadonlyArray<FinishedGame>; avatar?: string } = {},
): FakeServer {
  let record = start;
  let challenges: ReadonlyArray<OpenChallenge> = options.challenges ?? [];
  const challengeListeners = new Set<(challenges: ReadonlyArray<OpenChallenge>) => void>();
  const requests: Array<string> = [];
  const created: Array<NewChallenge> = [];
  let refusal: string | null = null;

  const setOpenChallenges = (next: ReadonlyArray<OpenChallenge>): void => {
    challenges = next;
    for (const listener of challengeListeners) {
      listener(challenges);
    }
  };

  /** A challenge request: refused if refuseNext asked for it, else recorded and done. */
  const request = async (description: string, done: () => void = () => {}): Promise<void> => {
    await Promise.resolve();
    if (refusal !== null) {
      const message = refusal;
      refusal = null;
      throw new OgsRequestError(message);
    }
    requests.push(description);
    done();
  };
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
      publish({ ...record, phase: 'finished', result: { winner: opponentOf(myColor), reason: 'Resignation', ended: null } });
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
      publish({ ...record, phase: 'finished', result: { winner: 'white', reason: '0.5 points', ended: null } });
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
    activeGames: () => Promise.resolve(options.games ?? []),
    async finishedGames(_playerId, page, pageSize) {
      await Promise.resolve();
      const all = options.finished ?? [];
      const from = (page - 1) * pageSize;
      return { games: all.slice(from, from + pageSize), more: from + pageSize < all.length, total: all.length };
    },
    watchActiveGames: () => () => {},
    openGame(_gameId, onUpdate) {
      listener = onUpdate;
      // The server answers game/connect with the whole game.
      queueMicrotask(() => listener?.({ kind: 'record', record }));
      return channel;
    },
    watchOpenChallenges(listener) {
      challengeListeners.add(listener);
      // The server answers seek_graph/connect with every open challenge.
      queueMicrotask(() => {
        if (challengeListeners.has(listener)) {
          listener(challenges);
        }
      });
      return () => challengeListeners.delete(listener);
    },
    acceptChallenge: challengeId =>
      request(`accept ${challengeId}`, () => setOpenChallenges(challenges.filter(c => c.id !== challengeId))),
    async createChallenge(challenge) {
      const id = 5000 + created.length;
      await request(`create ${id}`, () => {
        created.push(challenge);
        const mine = openChallenge(id, {
          creator: ME,
          creatorRank: MY_RANK,
          width: challenge.size,
          height: challenge.size,
          ranked: challenge.ranked,
          minRank: challenge.minRank,
          maxRank: challenge.maxRank,
          time: challenge.time,
        });
        setOpenChallenges([...challenges, mine]);
      });
      return { challengeId: id, gameId: 1000 + id };
    },
    withdrawChallenge: challengeId =>
      request(`withdraw ${challengeId}`, () => setOpenChallenges(challenges.filter(c => c.id !== challengeId))),
    serverNow: () => 0,
    close() {},
  };

  return {
    account: {
      hasToken: () => true,
      session: () => Promise.resolve({ me: { ...ME, rank: MY_RANK, avatar: options.avatar ?? null }, connection }),
      reconnect: () => {},
    },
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
    setOpenChallenges,
    requests,
    created,
    refuseNext(message) {
      refusal = message;
    },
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
