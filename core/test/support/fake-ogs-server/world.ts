// What the fake OGS knows: one signed-in player ("tester"), their opponents, games in play,
// two years of finished games with a rating history that follows from them, and open challenges.
// It's made from a seed, so every run starts the same, and kept in memory, so moves, finished
// games and challenges change it until the server stops. Every move is checked with Goban, as
// OGS checks them. server.ts puts it on HTTP and a WebSocket in OGS's own formats.
import { markGroup, newGame, pass, play } from '@kiranpg/goban';
import type { Game } from '@kiranpg/goban';

// ─── People ──────────────────────────────────────────────────────────────────────────────────────

export interface FakePlayer {
  readonly id: number;
  readonly username: string;
  readonly country: string;
  rating: number;
  deviation: number;
}

/** OGS's rank number for a rating (rating_to_rank in online-go.com's rank_utils.ts). */
export function rankingOf(rating: number): number {
  return Math.log(Math.min(6000, Math.max(100, rating)) / 525) * 23.15;
}

const OPPONENTS: ReadonlyArray<[string, string, number]> = [
  ['hoshimi', 'jp', 1720],
  ['tenuki_tom', 'us', 1580],
  ['kurobune', 'jp', 1880],
  ['seki_sam', 'gb', 1650],
  ['ko_fight', 'kr', 1790],
  ['gote', 'de', 1450],
  ['shicho', 'cn', 1950],
  ['miai_marta', 'es', 1530],
  ['sabaki', 'fr', 1610],
  ['nakade', 'br', 1380],
  ['hane_hans', 'nl', 1700],
  ['tsumego_tara', 'au', 1490],
];

// ─── Games ───────────────────────────────────────────────────────────────────────────────────────

export type FakePhase = 'play' | 'stone removal' | 'finished';

export interface FakeGame {
  readonly id: number;
  readonly name: string;
  readonly size: 9 | 13 | 19;
  readonly komi: number;
  readonly ranked: boolean;
  readonly black: FakePlayer;
  readonly white: FakePlayer;
  /** OGS's packing: [x, y, ms taken]; a pass is [-1, -1, ms]. */
  moves: Array<[number, number, number]>;
  phase: FakePhase;
  /** Dead stones while scoring, as letter pairs. */
  removed: string;
  readonly started: number;
  ended: number | null;
  winner: number | null;
  outcome: string;
  annulled: boolean;
  /** When the last move was made (or the game started), ms. */
  lastMove: number;
  /** Each player's thinking time left at their last move, seconds (Fischer, correspondence). */
  thinking: { black: number; white: number };
  pausedForWeekend: boolean;
  /** The players' chat, oldest first. */
  chat: Array<FakeChatLine>;
}

/** A line of a game's chat between its players. */
export interface FakeChatLine {
  readonly id: string;
  readonly playerId: number;
  readonly text: string;
  /** The move it was about. */
  readonly move: number;
  /** When it was said, ms. */
  readonly date: number;
}

/** A correspondence Fischer clock: three days, a day a move, at most a week. */
export const TIME = { initial: 3 * 86_400, increment: 86_400, max: 7 * 86_400 } as const;

export interface FakeChallenge {
  readonly id: number;
  readonly gameId: number;
  readonly creator: FakePlayer;
  readonly name: string;
  readonly size: 9 | 13 | 19;
  readonly ranked: boolean;
  readonly handicap: number;
  readonly komi: number | null;
  readonly rules: string;
  /** The creator's colour: 'automatic', 'random', 'black' or 'white'. */
  readonly creatorColor: string;
  readonly minRank: number;
  readonly maxRank: number;
  readonly timeControl: string;
  readonly timeParameters: Record<string, number | boolean | string>;
}

/** Something that happened, for server.ts to send to whoever is listening. */
export type WorldEvent =
  | { kind: 'move'; game: FakeGame; move: [number, number, number] }
  | { kind: 'gamedata'; game: FakeGame }
  | { kind: 'removed'; game: FakeGame }
  | { kind: 'scored'; game: FakeGame }
  | { kind: 'activeGame'; game: FakeGame }
  | { kind: 'chat'; game: FakeGame; line: FakeChatLine }
  | { kind: 'challengeAdded'; challenge: FakeChallenge }
  | { kind: 'challengeGone'; challengeId: number; started: boolean };

const LETTERS = 'abcdefghijklmnopqrstuvwxyz';
const DAY = 86_400_000;

/** A small seeded random number generator (mulberry32). */
function random(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d_2b_79_f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function pick<T>(rnd: () => number, items: ReadonlyArray<T>): T {
  const item = items[Math.floor(rnd() * items.length)];
  if (item === undefined) {
    throw new Error('nothing to pick from');
  }
  return item;
}

/** A random legal move, keeping off the first line early on; null if none is found (pass). */
function randomMove(board: Game, r: () => number): { x: number; y: number } | null {
  const edge = board.moveNumber < board.size * 2 ? 2 : 0;
  for (let tries = 0; tries < 200; tries++) {
    const x = edge + Math.floor(r() * (board.size - 2 * edge));
    const y = edge + Math.floor(r() * (board.size - 2 * edge));
    if (play(board, { x, y }).ok) {
      return { x, y };
    }
  }
  return null;
}

export interface World {
  readonly me: FakePlayer;
  readonly players: ReadonlyMap<number, FakePlayer>;
  readonly games: ReadonlyMap<number, FakeGame>;
  readonly challenges: ReadonlyMap<number, FakeChallenge>;
  /** My rated games, oldest first, with my rating after each: the rating history. */
  readonly history: ReadonlyArray<{ game: FakeGame; rating: number; deviation: number; opponentRating: number }>;
  /** When my rating history starts (the starting rating's row), ms. */
  readonly joined: number;
  listen(listener: (event: WorldEvent) => void): () => void;
  /** Gives a finished game its moves, which are made the first time someone opens it. */
  prepare(game: FakeGame): void;
  /** A move by `playerId`: a point, or null to pass. Returns why it was refused, or null. */
  move(gameId: number, playerId: number, point: { x: number; y: number } | null): string | null;
  resign(gameId: number, playerId: number): string | null;
  /** `playerId` says this in a game's chat, about `move`. Returns why it was refused, or null. */
  say(gameId: number, playerId: number, text: string, move: number): string | null;
  setRemoved(gameId: number, playerId: number, stones: string, removed: boolean): string | null;
  acceptRemoved(gameId: number, playerId: number): string | null;
  rejectRemoved(gameId: number, playerId: number): string | null;
  acceptChallenge(challengeId: number, playerId: number): FakeGame | string;
  createChallenge(creator: FakePlayer, body: CreateBody): FakeChallenge;
  withdrawChallenge(challengeId: number, playerId: number): string | null;
  /** Stops the opponents' timers. */
  close(): void;
}

/** The parts of POST /api/v1/challenges the fake reads. */
export interface CreateBody {
  min_ranking?: number;
  max_ranking?: number;
  challenger_color?: string;
  game?: {
    name?: string;
    rules?: string;
    ranked?: boolean;
    width?: number;
    handicap?: number;
    komi?: number;
    time_control?: string;
    time_control_parameters?: Record<string, number | boolean | string>;
  };
}

export interface WorldOptions {
  /** Now, ms: the world is made relative to it. */
  now?: number;
  seed?: number;
  /** How long opponents take to answer a move, ms. */
  replyDelay?: number;
  /** How long before someone accepts a challenge I post, ms; 0 for never. */
  acceptDelay?: number;
}

export function createWorld(options: WorldOptions = {}): World {
  const now = options.now ?? Date.now();
  const rnd = random(options.seed ?? 42);
  const replyDelay = options.replyDelay ?? 2500;
  const acceptDelay = options.acceptDelay ?? 15_000;
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const later = (ms: number, run: () => void): void => {
    const timer = setTimeout(() => {
      timers.delete(timer);
      run();
    }, ms);
    timers.add(timer);
  };

  const me: FakePlayer = { id: 900_001, username: 'tester', country: 'in', rating: 1500, deviation: 350 };
  const players = new Map<number, FakePlayer>([[me.id, me]]);
  const opponents = OPPONENTS.map(([username, country, rating], i): FakePlayer => ({ id: 900_101 + i, username, country, rating, deviation: 62 + i * 3 }));
  for (const player of opponents) {
    players.set(player.id, player);
  }
  const games = new Map<number, FakeGame>();
  const challenges = new Map<number, FakeChallenge>();
  const history: Array<{ game: FakeGame; rating: number; deviation: number; opponentRating: number }> = [];
  const listeners = new Set<(event: WorldEvent) => void>();
  const emit = (event: WorldEvent): void => {
    for (const listener of listeners) {
      listener(event);
    }
  };
  let nextGameId = 9_000_001;
  let nextChallengeId = 7001;

  // ── Goban ──

  const gobanOf = (game: FakeGame): Game => {
    let board = newGame({ size: game.size, rules: 'japanese', komi: game.komi });
    for (const [x, y] of game.moves) {
      const result = x < 0 ? pass(board) : play(board, { x, y });
      if (!result.ok) {
        throw new Error(`game ${game.id} has an illegal move: ${result.error.message}`);
      }
      board = result.game;
    }
    return board;
  };

  /** `count` random moves from the start, a few seconds to a day apart. */
  const randomMoves = (size: 9 | 13 | 19, komi: number, count: number, r: () => number): Array<[number, number, number]> => {
    let board = newGame({ size, rules: 'japanese', komi });
    const moves: Array<[number, number, number]> = [];
    for (let i = 0; i < count; i++) {
      const point = randomMove(board, r);
      const result = point ? play(board, point) : pass(board);
      if (!result.ok) {
        break;
      }
      board = result.game;
      moves.push([point?.x ?? -1, point?.y ?? -1, Math.floor(r() * DAY)]);
    }
    return moves;
  };

  const colorOf = (game: FakeGame, playerId: number): 'black' | 'white' | null =>
    game.black.id === playerId ? 'black' : game.white.id === playerId ? 'white' : null;
  const toMove = (game: FakeGame): FakePlayer => (game.moves.length % 2 === 0 ? game.black : game.white);
  const opponentOf = (game: FakeGame, player: FakePlayer): FakePlayer => (game.black.id === player.id ? game.white : game.black);

  // ── Ratings ──

  /** Glicko-ish: enough that the history moves sensibly with results. */
  const rate = (player: FakePlayer, opponent: FakePlayer, score: number): void => {
    const expected = 1 / (1 + 10 ** ((opponent.rating - player.rating) / 400));
    const k = 12 + player.deviation / 5;
    player.rating += k * (score - expected);
    player.deviation = Math.max(60, player.deviation * 0.93);
  };

  /** A game that has just finished: into my rating history if it counts. */
  const recordFinished = (game: FakeGame): void => {
    if (!game.ranked || game.annulled || colorOf(game, me.id) === null) {
      return;
    }
    const opponent = opponentOf(game, me);
    const opponentRating = opponent.rating;
    rate(me, opponent, game.winner === me.id ? 1 : 0);
    history.push({ game, rating: me.rating, deviation: me.deviation, opponentRating });
  };

  // ── The seed: two years of finished games ──

  const joined = now - 730 * DAY;
  const endings = (r: number): string => (r < 0.55 ? 'Resignation' : r < 0.95 ? `${Math.floor(rnd() * 25) + 0.5} points` : 'Timeout');
  const finishedCount = 160;
  for (let i = 0; i < finishedCount; i++) {
    const ended = joined + DAY + Math.floor(((i + rnd()) / finishedCount) * 728 * DAY);
    const opponent = pick(rnd, opponents);
    const iAmBlack = rnd() < 0.5;
    const size = pick(rnd, [19, 19, 19, 13, 9] as const);
    const expected = 1 / (1 + 10 ** ((opponent.rating - me.rating) / 400));
    const iWon = rnd() < expected + 0.04;
    const outcome = endings(rnd());
    const game: FakeGame = {
      id: nextGameId++,
      name: 'Friendly Match',
      size,
      komi: 6.5,
      ranked: rnd() < 0.8,
      black: iAmBlack ? me : opponent,
      white: iAmBlack ? opponent : me,
      // Made when someone opens the game (movesOf), from the game's id.
      moves: [],
      phase: 'finished',
      removed: '',
      started: ended - Math.floor((5 + rnd() * 40) * DAY),
      ended,
      winner: iWon ? me.id : opponent.id,
      outcome,
      annulled: rnd() < 0.03,
      lastMove: ended,
      thinking: { black: TIME.initial, white: TIME.initial },
      pausedForWeekend: false,
      chat: [],
    };
    games.set(game.id, game);
    recordFinished(game);
  }

  // ── Games in play ──

  const startGame = (opponent: FakePlayer, size: 9 | 13 | 19, moveCount: number, myColor: 'black' | 'white', extra: Partial<FakeGame> = {}): FakeGame => {
    const r = random(nextGameId);
    const moves = randomMoves(size, 6.5, moveCount, r);
    const game: FakeGame = {
      id: nextGameId++,
      name: 'Friendly Match',
      size,
      komi: 6.5,
      ranked: true,
      black: myColor === 'black' ? me : opponent,
      white: myColor === 'black' ? opponent : me,
      moves,
      phase: 'play',
      removed: '',
      started: now - (moveCount + 3) * DAY,
      ended: null,
      winner: null,
      outcome: '',
      annulled: false,
      lastMove: now - Math.floor((0.2 + r() * 1.5) * DAY),
      thinking: { black: TIME.initial, white: TIME.initial },
      pausedForWeekend: false,
      chat: [],
      ...extra,
    };
    games.set(game.id, game);
    return game;
  };

  const [hoshimi, tenuki, kurobune, seki, ko, gote] = opponents as [FakePlayer, FakePlayer, FakePlayer, FakePlayer, FakePlayer, FakePlayer];
  // Move counts make it my move (even counts when I'm black) or theirs.
  const talkative = startGame(hoshimi, 19, 42, 'black');
  const travelling = startGame(tenuki, 13, 31, 'black');
  startGame(kurobune, 9, 17, 'white');
  startGame(ko, 19, 57, 'black', { pausedForWeekend: true });
  startGame(gote, 9, 8, 'white');
  // One being scored: played out, then two passes.
  const scoring = startGame(seki, 9, 60, 'black');
  scoring.moves.push([-1, -1, 3_600_000], [-1, -1, 7_200_000]);
  scoring.phase = 'stone removal';

  // ── Chat ──

  let nextChatId = 1;
  const addLine = (game: FakeGame, player: FakePlayer, text: string, move: number, date: number): FakeChatLine => {
    const line = { id: `fake-chat-${nextChatId++}`, playerId: player.id, text, move, date };
    game.chat.push(line);
    return line;
  };
  // A conversation over a game, and a line waiting in another.
  addLine(talkative, hoshimi, 'Hi! Have a good game 🙂', 0, talkative.started + 3_600_000);
  addLine(talkative, me, 'You too, good luck!', 0, talkative.started + 7_200_000);
  addLine(talkative, hoshimi, 'Didn’t expect the 3-3 so early', 12, talkative.started + 12 * DAY);
  addLine(talkative, me, 'Trying something new this month', 13, talkative.started + 13 * DAY);
  addLine(talkative, hoshimi, 'Ouch, I missed that cut', 38, now - DAY);
  addLine(travelling, tenuki, 'Heads up: travelling this week, my moves may be slow', 30, now - 3 * 3_600_000);

  /** What opponents say back to a message, in turn. */
  const ANSWERS = ['Thanks!', 'Good point', 'Hmm, let me think about that', '🙂', 'Agreed, that was the turning point'];
  let nextAnswer = 0;

  // ── Open challenges ──

  const seedChallenge = (creator: FakePlayer, size: 9 | 13 | 19, ranked: boolean, extra: Partial<FakeChallenge> = {}): void => {
    const challenge: FakeChallenge = {
      id: nextChallengeId++,
      gameId: nextGameId++,
      creator,
      name: 'Friendly Match',
      size,
      ranked,
      handicap: -1,
      komi: null,
      rules: 'japanese',
      creatorColor: 'automatic',
      minRank: 0,
      maxRank: 38,
      timeControl: 'fischer',
      timeParameters: { system: 'fischer', time_control: 'fischer', initial_time: TIME.initial, time_increment: TIME.increment, max_time: TIME.max, pause_on_weekends: true },
      ...extra,
    };
    challenges.set(challenge.id, challenge);
  };
  seedChallenge(pick(rnd, opponents), 19, true);
  seedChallenge(pick(rnd, opponents), 9, true, { creatorColor: 'black' });
  seedChallenge(pick(rnd, opponents), 13, false, { name: 'Teaching game' });
  seedChallenge(pick(rnd, opponents), 19, true, {
    timeControl: 'byoyomi',
    timeParameters: { system: 'byoyomi', time_control: 'byoyomi', main_time: 7 * 86_400, period_time: 86_400, periods: 5, pause_on_weekends: false },
  });
  seedChallenge(pick(rnd, opponents), 19, true, { minRank: 20, maxRank: 24, name: 'Ranked, 10k–6k' });

  // ── Changes ──

  /** Every move of a game: a finished one's are made the first time they're asked for. */
  const movesOf = (game: FakeGame): void => {
    if (game.moves.length > 0 || game.phase !== 'finished') {
      return;
    }
    const r = random(game.id);
    const count = game.size * game.size * 0.6 + Math.floor(r() * game.size * 2);
    game.moves = randomMoves(game.size, game.komi, Math.floor(count), r);
    if (game.outcome.endsWith('points')) {
      game.moves.push([-1, -1, 3_600_000], [-1, -1, 3_600_000]);
    }
  };

  const finish = (game: FakeGame, winner: FakePlayer, outcome: string): void => {
    game.phase = 'finished';
    game.ended = Date.now();
    game.winner = winner.id;
    game.outcome = outcome;
    recordFinished(game);
    emit({ kind: 'gamedata', game });
    emit({ kind: 'activeGame', game });
  };

  /** The opponent's answer to my move, after replyDelay: a random move, or a pass after mine. */
  const reply = (game: FakeGame): void => {
    later(replyDelay, () => {
      if (game.phase !== 'play' || toMove(game).id === me.id) {
        return;
      }
      const last = game.moves.at(-1);
      const board = gobanOf(game);
      const point = last && last[0] < 0 ? null : randomMove(board, Math.random);
      applyMove(game, point);
    });
  };

  const applyMove = (game: FakeGame, point: { x: number; y: number } | null): void => {
    const mover = toMove(game);
    const color = colorOf(game, mover.id) ?? 'black';
    const at = Date.now();
    // Fischer: the time used comes off, the increment goes on, up to the most allowed.
    game.thinking[color] = Math.min(TIME.max, Math.max(0, game.thinking[color] - (at - game.lastMove) / 1000) + TIME.increment);
    const move: [number, number, number] = [point?.x ?? -1, point?.y ?? -1, at - game.lastMove];
    game.moves.push(move);
    game.lastMove = at;
    emit({ kind: 'move', game, move });
    const lastTwo = game.moves.slice(-2);
    if (lastTwo.length === 2 && lastTwo.every(([x]) => x < 0)) {
      game.phase = 'stone removal';
      game.removed = '';
      emit({ kind: 'gamedata', game });
    }
    emit({ kind: 'activeGame', game });
  };

  const findGame = (gameId: number, playerId: number): FakeGame | string => {
    const game = games.get(gameId);
    if (!game) {
      return 'Game not found';
    }
    return colorOf(game, playerId) ? game : 'You are not playing in this game';
  };

  /** The points each side has, with the dead stones marked; Goban counts as OGS would. */
  const score = (game: FakeGame): { winner: FakePlayer; margin: number } => {
    let board = gobanOf(game);
    for (let i = 0; i + 1 < game.removed.length; i += 2) {
      const point = { x: LETTERS.indexOf(game.removed.charAt(i)), y: LETTERS.indexOf(game.removed.charAt(i + 1)) };
      const marked = markGroup(board, point, 'dead');
      if (marked.ok) {
        board = marked.game;
      }
    }
    const black = board.score?.black ?? 0;
    const white = board.score?.white ?? game.komi;
    return black > white ? { winner: game.black, margin: black - white } : { winner: game.white, margin: white - black };
  };

  const startFrom = (challenge: FakeChallenge, acceptor: FakePlayer): FakeGame => {
    const creatorBlack = challenge.creatorColor === 'black' || (challenge.creatorColor !== 'white' && Math.random() < 0.5);
    const game: FakeGame = {
      id: challenge.gameId,
      name: challenge.name,
      size: challenge.size,
      komi: challenge.komi ?? 6.5,
      ranked: challenge.ranked,
      black: creatorBlack ? challenge.creator : acceptor,
      white: creatorBlack ? acceptor : challenge.creator,
      moves: [],
      phase: 'play',
      removed: '',
      started: Date.now(),
      ended: null,
      winner: null,
      outcome: '',
      annulled: false,
      lastMove: Date.now(),
      thinking: { black: TIME.initial, white: TIME.initial },
      pausedForWeekend: false,
      chat: [],
    };
    games.set(game.id, game);
    challenges.delete(challenge.id);
    emit({ kind: 'challengeGone', challengeId: challenge.id, started: true });
    emit({ kind: 'activeGame', game });
    if (toMove(game).id !== me.id) {
      reply(game);
    }
    return game;
  };

  return {
    me,
    players,
    games,
    challenges,
    history,
    joined,
    listen(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    prepare: movesOf,
    move(gameId, playerId, point) {
      const game = findGame(gameId, playerId);
      if (typeof game === 'string') {
        return game;
      }
      if (game.phase !== 'play') {
        return 'The game is not being played';
      }
      if (toMove(game).id !== playerId) {
        return 'It is not your turn';
      }
      if (point && !play(gobanOf(game), point).ok) {
        return 'Illegal move';
      }
      applyMove(game, point);
      reply(game);
      return null;
    },
    say(gameId, playerId, text, move) {
      const game = findGame(gameId, playerId);
      if (typeof game === 'string') {
        return game;
      }
      if (!text.trim()) {
        return 'Nothing to say';
      }
      if (move < 0 || move > game.moves.length) {
        return 'No such move';
      }
      const player = players.get(playerId) ?? me;
      emit({ kind: 'chat', game, line: addLine(game, player, text, move, Date.now()) });
      // The opponent answers me, about the latest move.
      if (player.id === me.id) {
        later(replyDelay, () => {
          const answer = ANSWERS[nextAnswer++ % ANSWERS.length] ?? '🙂';
          emit({ kind: 'chat', game, line: addLine(game, opponentOf(game, me), answer, game.moves.length, Date.now()) });
        });
      }
      return null;
    },
    resign(gameId, playerId) {
      const game = findGame(gameId, playerId);
      if (typeof game === 'string') {
        return game;
      }
      if (game.phase === 'finished') {
        return 'The game is over';
      }
      const player = players.get(playerId) ?? me;
      finish(game, opponentOf(game, player), 'Resignation');
      return null;
    },
    setRemoved(gameId, playerId, stones, removed) {
      const game = findGame(gameId, playerId);
      if (typeof game === 'string') {
        return game;
      }
      if (game.phase !== 'stone removal') {
        return 'The game is not being scored';
      }
      const marked = new Set(game.removed.match(/../g) ?? []);
      for (const pair of stones.match(/../g) ?? []) {
        if (removed) {
          marked.add(pair);
        } else {
          marked.delete(pair);
        }
      }
      game.removed = [...marked].join('');
      emit({ kind: 'removed', game });
      return null;
    },
    acceptRemoved(gameId, playerId) {
      const game = findGame(gameId, playerId);
      if (typeof game === 'string') {
        return game;
      }
      if (game.phase !== 'stone removal') {
        return 'The game is not being scored';
      }
      // The opponent agrees at once.
      const { winner, margin } = score(game);
      game.phase = 'finished';
      game.ended = Date.now();
      game.winner = winner.id;
      game.outcome = `${margin} points`;
      recordFinished(game);
      emit({ kind: 'scored', game });
      emit({ kind: 'gamedata', game });
      emit({ kind: 'activeGame', game });
      return null;
    },
    rejectRemoved(gameId, playerId) {
      const game = findGame(gameId, playerId);
      if (typeof game === 'string') {
        return game;
      }
      if (game.phase !== 'stone removal') {
        return 'The game is not being scored';
      }
      game.phase = 'play';
      game.removed = '';
      emit({ kind: 'gamedata', game });
      emit({ kind: 'activeGame', game });
      return null;
    },
    acceptChallenge(challengeId, playerId) {
      const challenge = challenges.get(challengeId);
      const player = players.get(playerId);
      if (!challenge || !player) {
        return 'Challenge not found';
      }
      if (challenge.creator.id === playerId) {
        return "You can't accept your own challenge";
      }
      return startFrom(challenge, player);
    },
    createChallenge(creator, body) {
      const width = body.game?.width;
      const size = width === 9 || width === 13 ? width : 19;
      const challenge: FakeChallenge = {
        id: nextChallengeId++,
        gameId: nextGameId++,
        creator,
        name: body.game?.name ?? 'Friendly Match',
        size,
        ranked: body.game?.ranked ?? true,
        handicap: body.game?.handicap ?? -1,
        komi: body.game?.komi ?? null,
        rules: body.game?.rules ?? 'japanese',
        creatorColor: body.challenger_color ?? 'automatic',
        minRank: body.min_ranking ?? 0,
        maxRank: body.max_ranking ?? 38,
        timeControl: body.game?.time_control ?? 'fischer',
        timeParameters: body.game?.time_control_parameters ?? {},
      };
      challenges.set(challenge.id, challenge);
      emit({ kind: 'challengeAdded', challenge });
      if (acceptDelay > 0) {
        // Someone takes it up, as would happen on OGS sooner or later.
        later(acceptDelay, () => {
          if (challenges.has(challenge.id)) {
            startFrom(challenge, pick(Math.random, opponents));
          }
        });
      }
      return challenge;
    },
    withdrawChallenge(challengeId, playerId) {
      const challenge = challenges.get(challengeId);
      if (!challenge) {
        return 'Challenge not found';
      }
      if (challenge.creator.id !== playerId) {
        return 'Not your challenge';
      }
      challenges.delete(challengeId);
      emit({ kind: 'challengeGone', challengeId, started: false });
      return null;
    },
    close() {
      for (const timer of timers) {
        clearTimeout(timer);
      }
      timers.clear();
      listeners.clear();
    },
  };
}
