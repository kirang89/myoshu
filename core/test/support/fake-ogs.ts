// A stand-in for OGS: an account whose connection opens one game, served by a small simulation
// that applies commands the way the server would (checking them with Goban's rules) and sends
// back whole records, plus a list of open challenges to accept, post and withdraw. Shared by the
// unit tests and the property tests.
import { readFileSync } from 'node:fs';
import { markGroup, newGame, pass, play, resumePlay } from '@kiranpg/goban';
import type { Game } from '@kiranpg/goban';
import { createAccount } from '../../src/account.ts';
import type { Account } from '../../src/account.ts';
import { AUTOMATIC_HANDICAP } from '../../src/game/challenge.ts';
import type { NewChallenge, OpenChallenge } from '../../src/game/challenge.ts';
import type { ChatMessage } from '../../src/game/chat.ts';
import type { GameClock } from '../../src/game/clock.ts';
import { opponentOf } from '../../src/game/game-record.ts';
import type { Color, FinishedGame, GameRecord, GameSummary, Move, Player, Point } from '../../src/game/game-record.ts';
import { OGS_SERVER, OgsRequestError, profileReads, SignInError } from '../../src/ogs/connection.ts';
import type { Platform } from '../../src/platform.ts';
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

/** The OGS player whose real profile the fixtures hold (core/test/support/fixtures/gaman/). */
export const GAMAN: Player = { id: 1_032_314, name: 'gaman' };

/** An answer from OGS: its status, content type and body, byte for byte. */
export interface Answer {
  readonly status: number;
  readonly contentType: string;
  readonly body: string;
}

/**
 * A player's profile answers as captured from OGS by tools/capture-profile-fixtures.ts
 * (`just profile-fixtures`), keyed by the URLs the core asks (profileUrls).
 */
export function capturedAnswers(username: string): Map<string, Answer> {
  const dir = new URL(`fixtures/${username}/`, import.meta.url);
  const index = JSON.parse(readFileSync(new URL('responses.json', dir), 'utf8')) as {
    responses: { [url: string]: { file: string; status: number; contentType: string } };
  };
  return new Map(
    Object.entries(index.responses).map(([url, r]) => [url, { status: r.status, contentType: r.contentType, body: readFileSync(new URL(r.file, dir), 'utf8') }]),
  );
}

/** The fixture file a profile URL was saved in, as text. */
export function captured(username: string, file: string): string {
  return readFileSync(new URL(`fixtures/${username}/${file}`, import.meta.url), 'utf8');
}

/** A request to OGS as the tests name it: "player 7", "history 7", "tally 7", "tally 7 ranked". */
function describe(url: string): string {
  const id = /\/player(?:s)?\/(\d+)/.exec(url)?.[1] ?? '?';
  if (url.includes('/v5-rating-history')) {
    return `history ${id}`;
  }
  if (url.includes('/games/')) {
    return `tally ${id}${url.includes('ranked=true') ? ' ranked' : url.includes('ranked=false') ? ' unranked' : ''}`;
  }
  return `player ${id}`;
}

/** A page of OGS's games list as the tally reads it: the count, and the newest game. */
export function gamesPage(count: number, newestGameId: number | null): string {
  return JSON.stringify({ count, next: null, previous: null, results: newestGameId === null ? [] : [{ id: newestGameId }] });
}

/** One rated game as a row of OGS's rating history (TSV). */
export interface HistoryRow {
  readonly gameId: number;
  /** Unix seconds. */
  readonly ended: number;
  readonly black?: boolean;
  readonly rating?: number;
  readonly deviation?: number;
  readonly opponentRating?: number;
  /** 1 won, 0 lost, 0.5 drawn. */
  readonly outcome: number;
  readonly result?: string;
  readonly annulled?: boolean;
}

/** OGS's rating history as it sends it: tab-separated, a header row, newest first, ending with the starting rating unless `complete` is false. */
export function historyTsv(rows: ReadonlyArray<HistoryRow>, complete = true): string {
  const header = 'ended\tgame_id\tplayed_black\thandicap\trating\tdeviation\tvolatility\topponent_id\topponent_rating\topponent_deviation\toutcome\textra\tannulled\tresult';
  const lines = rows
    .toSorted((a, b) => b.ended - a.ended)
    .map(r =>
      [r.ended, r.gameId, r.black ? 1 : 0, 0, (r.rating ?? 1600).toFixed(2), (r.deviation ?? 64).toFixed(2), '0.06', 2, (r.opponentRating ?? 1600).toFixed(2), '64.00', r.outcome, 'null', r.annulled ? 1 : 0, r.result ?? 'Resignation'].join('\t'),
    );
  const first = rows.length ? Math.min(...rows.map(r => r.ended)) - 86_400 : 0;
  const start = complete ? [`${first}\t0\t0\t0\t1500.00\t350.00\t0.060000\t0\t0.00\t0.00\t-1\t{"special":"initial rating"}\t0\t`] : [];
  return [header, ...lines, ...start].join('\n') + '\n';
}

/** Storage that lasts as long as the object: a host's, for tests. Records are kept apart, in `records`. */
export function memoryStorage(): Pick<Platform, 'loadStored' | 'saveStored' | 'removeStored' | 'loadRecord' | 'saveRecord'> & {
  readonly saved: Map<string, string>;
  readonly records: Map<string, string>;
} {
  const saved = new Map<string, string>();
  const records = new Map<string, string>();
  return {
    saved,
    records,
    loadStored: key => saved.get(key) ?? null,
    saveStored: (key, text) => saved.set(key, text),
    removeStored: key => saved.delete(key),
    loadRecord: key => records.get(key) ?? null,
    saveRecord: (key, text) => {
      records.set(key, text);
      return true;
    },
  };
}

/** A whole Platform over memoryStorage. */
export function memoryPlatform(): Platform & { readonly saved: Map<string, string>; readonly records: Map<string, string> } {
  return { ...memoryStorage(), readToken: () => 'token', tokenRefused() {}, deviceId: () => 'device', appVersion: () => 'test', ogsServer: () => OGS_SERVER };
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
  /**
   * OGS's answers to the profile's requests, by URL (see profileUrls): captured from the real
   * server, and changed with serve(). While `down`, every one is a 502.
   */
  readonly ogs: { readonly answers: Map<string, Answer>; down: boolean };
  /** Answers a URL with this body from now on, as OGS would: JSON for the API, text for the rating history. */
  serve(url: string, body: string): void;
  /** Holds profile answers back until the returned function is called. */
  holdProfile(): () => void;
  /** Profile requests the server took: "player 7", "history 7", "tally 7", "tally 7 ranked". */
  readonly profileRequests: Array<string>;
  /** Tells whoever watches my games that this one changed, as the socket's active_game would. */
  announceGame(game: GameSummary): void;
  /** The host's storage, where the account keeps what it saves. */
  readonly platform: Platform & { readonly saved: Map<string, string> };
  /** While false, OGS can't be reached: signing in fails, as it would with no network. */
  setReachable(reachable: boolean): void;
  /** Games whose records were fetched over REST (gameRecord), in order. */
  readonly recordRequests: Array<number>;
  /** Chat messages I sent, with the move each was about. */
  readonly said: Array<{ readonly text: string; readonly move: number }>;
  /** My opponent says this in the chat, about `move` (the latest move unless said). */
  opponentSays(text: string, move?: number): void;
  /** Sends a chat update as the socket would: a line again, lines removed, or a reset. */
  sendChat(update: GameUpdate): void;
}

/** What signing in or asking OGS fails with when it can't be reached. */
function unreachable(): Error {
  return new SignInError('server-error', "Can't reach OGS. Check the connection.");
}

/** A server with one game in it, where I play `myColor`. */
export function fakeServer(
  start: GameRecord,
  options: {
    games?: Array<GameSummary>;
    challenges?: ReadonlyArray<OpenChallenge>;
    finished?: ReadonlyArray<FinishedGame>;
    avatar?: string;
    /** Who is signed in: ME unless said. */
    me?: Player;
    /** OGS's answers to the profile's requests, by URL: gaman's, as captured, unless said. */
    answers?: ReadonlyMap<string, Answer>;
    /** Records of other games than the open one, for gameRecord; the open one's is always there. */
    records?: ReadonlyArray<GameRecord>;
    /** The host's storage: a fresh one unless said, as for an app started again over the same data. */
    platform?: Platform & { readonly saved: Map<string, string> };
    /** Whether OGS can be reached at first. */
    reachable?: boolean;
    /** Now, in ms, for what the account saves. */
    now?: () => number;
  } = {},
): FakeServer {
  let record = start;
  let challenges: ReadonlyArray<OpenChallenge> = options.challenges ?? [];
  const challengeListeners = new Set<(challenges: ReadonlyArray<OpenChallenge>) => void>();
  const requests: Array<string> = [];
  const created: Array<NewChallenge> = [];
  let refusal: string | null = null;
  const ogs = { answers: new Map(options.answers ?? capturedAnswers('gaman')), down: false };
  const profileRequests: Array<string> = [];
  const gameWatchers = new Set<(game: GameSummary) => void>();
  let held: Promise<void> | null = null;
  /** OGS over HTTP, for the profile's reads: the captured answer at the URL, with its status and content type. */
  const fetchFromOgs = async (url: string): Promise<Response> => {
    profileRequests.push(describe(url));
    await (held ?? Promise.resolve());
    const answer = ogs.answers.get(url);
    if (ogs.down) {
      return new Response('', { status: 502 });
    }
    if (!answer) {
      return new Response('{"detail":"Not found."}', { status: 404, headers: { 'Content-Type': 'application/json' } });
    }
    return new Response(answer.body, { status: answer.status, headers: { 'Content-Type': answer.contentType } });
  };
  const profile = profileReads(fetchFromOgs);
  const platform = options.platform ?? memoryPlatform();
  let reachable = options.reachable ?? true;
  const recordRequests: Array<number> = [];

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
  const said: Array<{ text: string; move: number }> = [];
  /** Chat lines so far, sent again on joining, as OGS sends the log. */
  const chatLog: Array<ChatMessage> = [];
  const say = (player: Player, text: string, move: number): void => {
    // A second apart, from the start of 2026: in order, and after any saved chatRead of 0.
    const message = { id: `chat-${chatLog.length + 1}`, playerId: player.id, name: player.name, text, move, time: Date.UTC(2026, 0, 1) + chatLog.length * 1000 };
    chatLog.push(message);
    listener?.({ kind: 'chat', message });
  };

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
    chat(text, move) {
      if (!text.trim() || move < 0 || move > record.moves.length) {
        refused.push(`bad chat: ${JSON.stringify(text)} at move ${move}`);
        return;
      }
      said.push({ text, move });
      say(myColor === 'black' ? record.players.black : record.players.white, text, move);
    },
    close() {
      listener = null;
    },
  };

  const connection: OgsConnection = {
    async activeGames() {
      await Promise.resolve();
      if (!reachable) {
        throw unreachable();
      }
      return options.games ?? [];
    },
    async finishedGames(_playerId, page, pageSize) {
      await Promise.resolve();
      if (!reachable) {
        throw unreachable();
      }
      const all = options.finished ?? [];
      const from = (page - 1) * pageSize;
      return { games: all.slice(from, from + pageSize), more: from + pageSize < all.length, total: all.length };
    },
    player: playerId => profile.player(playerId),
    ratingHistory: playerId => profile.ratingHistory(playerId),
    finishedTally: (playerId, ranked) => profile.finishedTally(playerId, ranked),
    async gameRecord(gameId) {
      await Promise.resolve();
      recordRequests.push(gameId);
      if (!reachable) {
        throw unreachable();
      }
      const found = gameId === record.id ? record : options.records?.find(r => r.id === gameId);
      if (!found) {
        throw new SignInError('server-error', `OGS answered 404 for games/${gameId}.`);
      }
      return found;
    },
    watchActiveGames(watcher) {
      gameWatchers.add(watcher);
      return () => gameWatchers.delete(watcher);
    },
    openGame(_gameId, onUpdate) {
      listener = onUpdate;
      // The server answers game/connect with the whole game, then the chat log a line at a time.
      queueMicrotask(() => {
        listener?.({ kind: 'record', record });
        for (const message of chatLog) {
          listener?.({ kind: 'chat', message });
        }
      });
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
    networkBack: () => {},
    close() {},
  };

  const me = { ...(options.me ?? ME), rank: MY_RANK, avatar: options.avatar ?? null };
  const account = createAccount(
    platform,
    async () => {
      await Promise.resolve();
      if (!reachable) {
        throw unreachable();
      }
      return { me, connection };
    },
    options.now,
  );

  return {
    account,
    platform,
    setReachable(next) {
      reachable = next;
    },
    recordRequests,
    record: () => record,
    refused,
    said,
    opponentSays(text, move) {
      say(myColor === 'black' ? record.players.white : record.players.black, text, move ?? record.moves.length);
    },
    sendChat(update) {
      listener?.(update);
    },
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
    ogs,
    serve(url, body) {
      const json = !url.includes('/termination-api/');
      ogs.answers.set(url, { status: 200, contentType: json ? 'application/json' : 'text/plain; charset=utf-8', body });
    },
    profileRequests,
    holdProfile() {
      const { promise, resolve } = Promise.withResolvers<void>();
      held = promise;
      return () => {
        held = null;
        resolve();
      };
    },
    announceGame(game) {
      for (const watcher of gameWatchers) {
        watcher(game);
      }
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
