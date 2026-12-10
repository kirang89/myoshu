// A signed-in connection to OGS: REST calls and the live socket behind one small interface. It
// hides the protocol: message names, point encoding, JWTs and their renewal, reconnecting and
// rejoining games, and OGS's piecemeal game events, which it folds into whole game records.
// goban-engine is a CommonJS bundle: Node sees only its default export (Vite sees both).
import gobanEngine from 'goban-engine';
import type { GobanSocket as OgsSocket } from 'goban-engine';
import type { CreatedChallenge, NewChallenge, OpenChallenge } from '../game/challenge.ts';
import type { ChatMessage } from '../game/chat.ts';
import type { GameClock } from '../game/clock.ts';
import type { FinishedGamesPage, GameRecord, GameSummary, Player, Point } from '../game/game-record.ts';
import type { FinishedTally, PlayerDetails, RatingHistory } from '../game/player-stats.ts';
import type { Platform } from '../platform.ts';
import {
  challengeBody,
  chatFrom,
  clockFrom,
  createdFrom,
  encodePoint,
  encodePoints,
  finishedPageFrom,
  PASS_MOVE,
  PLAYERS_CHAT,
  playerFrom,
  ratingHistoryFrom,
  recordFromGameData,
  seekEntryChange,
  summaryFrom,
  tallyFrom,
  unsupportedReason,
} from './wire-format.ts';
import type { WireActiveGame, WireChatMessage, WireClock, WireCreatedChallenge, WireGameData, WireGamesPage, WireMove, WirePhase, WirePlayer, WireSeekEntry } from './wire-format.ts';

const { GobanSocket } = gobanEngine;
/** OGS itself. A Platform can name another server that speaks its API (a fake one, for development). */
export const OGS_SERVER = 'https://online-go.com';

export type SignInProblem = 'no-token' | 'token-refused' | 'server-error';

export class SignInError extends Error {
  readonly problem: SignInProblem;
  constructor(problem: SignInProblem, message: string) {
    super(message);
    this.name = 'SignInError';
    this.problem = problem;
  }
}

/** OGS turned down a request, such as accepting a challenge someone else just took. The message is OGS's, or says what failed. */
export class OgsRequestError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OgsRequestError';
  }
}

/**
 * What a game channel reports: a whole new record, a clock, a refusal of something we sent, or the
 * players' chat: a line said (the log comes a line at a time on joining, so lines can come again),
 * lines taken down by a moderator, or the log about to be sent again from the start.
 */
export type GameUpdate =
  | { readonly kind: 'record'; readonly record: GameRecord }
  | { readonly kind: 'unsupported'; readonly reason: string }
  | { readonly kind: 'clock'; readonly clock: GameClock }
  | { readonly kind: 'refused'; readonly reason: string }
  | { readonly kind: 'chat'; readonly message: ChatMessage }
  | { readonly kind: 'chat-removed'; readonly ids: ReadonlyArray<string> }
  | { readonly kind: 'chat-reset' };

/** One game, live. Commands go to the server; what the server says comes back as updates. */
export interface GameChannel {
  play(point: Point): void;
  pass(): void;
  resign(): void;
  /** While scoring: mark these stones dead, or alive again. */
  markStones(points: ReadonlyArray<Point>, dead: boolean): void;
  /** While scoring: agree to the dead stones as they are marked. */
  acceptScore(): void;
  /** While scoring: go back to playing. */
  resumePlay(): void;
  /** Says something in the players' chat, about the position after `move` moves. It comes back as a chat update. */
  chat(text: string, move: number): void;
  close(): void;
}

/** Who signed in: their player on OGS, with their rank and avatar. */
export interface Me extends Player {
  /** As OGS numbers ranks (see rankText). */
  readonly rank: number;
  /** An image URL for their OGS avatar, or null if OGS gave none. */
  readonly avatar: string | null;
}

/** A signed-in session: who signed in, and the connection to OGS made with their token. */
export interface Session {
  readonly me: Me;
  readonly connection: OgsConnection;
}

/** The way to OGS: its REST API and its socket. It says nothing about who is signed in. */
export interface OgsConnection {
  /** My games that haven't finished. */
  activeGames(): Promise<Array<GameSummary>>;
  /** A player's name, country, avatar, rank and rating. */
  player(playerId: number): Promise<PlayerDetails>;
  /** A player's rated games, newest first, as they moved the rating. */
  ratingHistory(playerId: number): Promise<RatingHistory>;
  /** How many finished, not annulled games a player has (only the rated ones, if `ranked`), and the newest. One small request. */
  finishedTally(playerId: number, ranked?: boolean): Promise<FinishedTally>;
  /** A player's finished games, newest first, a page at a time; pages count from 1. */
  finishedGames(playerId: number, page: number, pageSize: number): Promise<FinishedGamesPage>;
  /** A game's whole record over the REST API, without the socket: to save a finished game for looking back at offline. */
  gameRecord(gameId: number): Promise<GameRecord>;
  /** Changes to my games as they happen. Returns a function that stops listening. */
  watchActiveGames(listener: (game: GameSummary) => void): () => void;
  openGame(gameId: number, listener: (update: GameUpdate) => void): GameChannel;
  /**
   * Everyone's open challenges, mine included, as a whole list each time it changes. The listener
   * is called with the list once OGS has sent it. Returns a function that stops listening.
   */
  watchOpenChallenges(listener: (challenges: ReadonlyArray<OpenChallenge>) => void): () => void;
  /** Accepts an open challenge, which starts its game. Rejects with an OgsRequestError if OGS refuses. */
  acceptChallenge(challengeId: number): Promise<void>;
  /** Posts an open challenge. Rejects with an OgsRequestError if OGS refuses. */
  createChallenge(challenge: NewChallenge): Promise<CreatedChallenge>;
  /** Takes one of my open challenges back. */
  withdrawChallenge(challengeId: number): Promise<void>;
  /** Now, on the server's clock, measured from the socket's pings. */
  serverNow(): number;
  /** The network came back: a socket that isn't open is started again now, and an open one checked. */
  networkBack(): void;
  close(): void;
}

/** Checks the token with OGS, finds out whose it is, and opens the socket. */
export async function signIn(platform: Platform): Promise<Session> {
  const token = platform.readToken();
  if (!token) {
    throw new SignInError('no-token', 'Not signed in to OGS.');
  }
  const server = platform.ogsServer();
  const rest = restClient(token, server);
  const config = await rest<{ user?: { id: number; username: string; ranking?: number; anonymous?: boolean; icon?: string }; user_jwt?: string }>('ui/config');
  // OGS answers an unknown token as it would a guest, rather than refusing it.
  if (!config.user || config.user.anonymous || !config.user_jwt) {
    throw new SignInError('token-refused', 'OGS treated the sign-in as a guest. Sign in again.');
  }
  const me: Me = {
    id: config.user.id,
    name: config.user.username,
    // OGS's own client starts an unknown rank at 18 (12k), as it does for guests.
    rank: config.user.ranking ?? 18,
    avatar: avatarAt(config.user.icon, AVATAR_PX),
  };
  return { me, connection: new Connection(rest, openSocket(platform, config.user_jwt, server), profileReads(tokenFetch(token), server)) };
}

/** Large enough for an avatar of up to 48 dp on a dense phone screen. */
const AVATAR_PX = 128;

/**
 * An OGS avatar's URL, asking for it [px] pixels square, or null if there's no usable one. OGS's
 * icons are either uploads, with the size in the file name ("…-32.png"), or Gravatars, with it in
 * the query ("…?s=32&d=retro"); either is asked for at the size wanted.
 */
export function avatarAt(icon: string | undefined, px: number): string | null {
  if (!icon?.startsWith('https://')) {
    return null;
  }
  return icon.replace(/-\d+\.png$/, `-${px}.png`).replace(/([?&]s=)\d+/, `$1${px}`);
}

type RestClient = <T>(path: string, change?: { method: 'POST' | 'DELETE'; body?: unknown }) => Promise<T>;

/**
 * Calls OGS's REST API. A read that fails is a sign-in problem (SignInError). A change OGS
 * refuses is about the change (OgsRequestError), unless OGS refused the token itself (401):
 * OGS answers 403 to changes it doesn't allow, such as accepting a challenge out of rank.
 */
function restClient(token: string, server: string): RestClient {
  return async <T>(path: string, change?: { method: 'POST' | 'DELETE'; body?: unknown }): Promise<T> => {
    const headers = new Headers({ Authorization: `Bearer ${token}`, Accept: 'application/json' });
    const request: RequestInit = { method: change?.method ?? 'GET', headers };
    if (change?.body !== undefined) {
      headers.set('Content-Type', 'application/json');
      request.body = JSON.stringify(change.body);
    }
    let response: Response;
    try {
      response = await fetch(`${server}/api/v1/${path}`, request);
    } catch {
      throw change ? new OgsRequestError("Can't reach OGS. Check the connection.") : new SignInError('server-error', "Can't reach OGS. Check the connection.");
    }
    if (response.status === 401 || (!change && response.status === 403)) {
      throw new SignInError('token-refused', 'OGS refused the sign-in. Sign in again.');
    }
    if (!response.ok) {
      if (change) {
        throw new OgsRequestError(refusalText(await response.text()) || `OGS answered ${response.status}.`);
      }
      throw new SignInError('server-error', `OGS answered ${response.status} for ${path}.`);
    }
    const text = await response.text();
    return (text ? JSON.parse(text) : null) as T;
  };
}

/** Where a player's profile comes from on OGS (or [server]). Test fixtures are captured from, and served at, these same URLs. */
export const profileUrls = (server: string = OGS_SERVER) => ({
  // /players/:id has all the profile needs; /players/:id/full adds groups, trophies and active
  // games, twenty times the size.
  player: (playerId: number): string => `${server}/api/v1/players/${playerId}`,
  /** Tab-separated text, not JSON. */
  ratingHistory: (playerId: number): string => `${server}/termination-api/player/${playerId}/v5-rating-history?speed=overall&size=0`,
  /** One game per page: what's read is the count, and the newest game. */
  finishedTally: (playerId: number, ranked?: boolean): string =>
    `${server}/api/v1/players/${playerId}/games/?ended__isnull=false&annulled=false&ordering=-ended&page_size=1${ranked === undefined ? '' : `&ranked=${ranked}`}`,
});

/** Fetches a URL; `withToken` says whether to send the token. */
export type ProfileFetch = (url: string, withToken: boolean) => Promise<Response>;

export type ProfileReads = Pick<OgsConnection, 'player' | 'ratingHistory' | 'finishedTally'>;

/**
 * The profile's reads, over any way of fetching: the signed-in connection's, or a test's fake
 * server, which serves captured answers at the same URLs. The rating history is asked for without
 * the token, as a plain GET, because OGS's termination API sends no CORS headers: a request with
 * an Authorization header would need a preflight it doesn't answer. (The Android app's WebView
 * fills in the missing header; see CoreHost.kt.) Failures are SignInErrors, as for any read.
 */
export function profileReads(get: ProfileFetch, server: string = OGS_SERVER): ProfileReads {
  const urls = profileUrls(server);
  async function read(url: string, withToken: boolean): Promise<string> {
    let response: Response;
    try {
      response = await get(url, withToken);
    } catch {
      throw new SignInError('server-error', "Can't reach OGS. Check the connection.");
    }
    if (withToken && (response.status === 401 || response.status === 403)) {
      throw new SignInError('token-refused', 'OGS refused the sign-in. Sign in again.');
    }
    if (!response.ok) {
      throw new SignInError('server-error', `OGS answered ${response.status} for ${new URL(url).pathname}.`);
    }
    return response.text();
  }
  return {
    async player(playerId) {
      return playerFrom(JSON.parse(await read(urls.player(playerId), true)) as WirePlayer, icon => avatarAt(icon, AVATAR_PX));
    },
    async ratingHistory(playerId) {
      return ratingHistoryFrom(await read(urls.ratingHistory(playerId), false));
    },
    async finishedTally(playerId, ranked) {
      return tallyFrom(JSON.parse(await read(urls.finishedTally(playerId, ranked), true)) as WireGamesPage);
    },
  };
}

function tokenFetch(token: string): ProfileFetch {
  return (url, withToken) => fetch(url, withToken ? { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } } : {});
}

/** What OGS said when it refused a change: its error text, or '' if the answer has none. */
export function refusalText(body: string): string {
  let parsed: unknown;
  try {
    parsed = JSON.parse(body);
  } catch {
    return '';
  }
  // OGS's API words refusals as {error}, {detail} or {field: [message]}.
  const first = (value: unknown): string => {
    if (typeof value === 'string') {
      return value;
    }
    if (Array.isArray(value)) {
      return value.map(first).find(Boolean) ?? '';
    }
    if (value !== null && typeof value === 'object') {
      // oxlint-disable-next-line quality/no-unsafe-dictionary-type -- A refusal has no fixed shape; this only looks for text in it.
      const record = value as Record<string, unknown>;
      return first(record.error) || first(record.detail) || first(record.message) || Object.values(record).map(first).find(Boolean) || '';
    }
    return '';
  };
  return first(parsed);
}

function openSocket(platform: Platform, jwt: string, server: string): OgsSocket {
  // GobanSocket turns http(s) into ws(s) itself.
  const socket = new GobanSocket(server);
  const login = {
    jwt,
    device_id: platform.deviceId(),
    user_agent: `Kimyou/${platform.appVersion()}`,
    language: 'en',
    client: 'kimyou',
    client_version: platform.appVersion(),
  };
  // GobanSocket logs in again by itself after every reconnect.
  socket.authenticate(login);
  // OGS sends a fresh JWT before the old one expires.
  socket.on('user/jwt', fresh => socket.authenticate({ ...login, jwt: fresh }));
  return socket;
}

/** GobanSocket pings every 10 s; with nothing heard for this long, the socket is taken for dead. */
const SOCKET_SILENT_MS = 30_000;

class Connection implements OgsConnection {
  private readonly rest: RestClient;
  private readonly profile: ProfileReads;
  private readonly socket: OgsSocket;
  /** When the socket last opened or answered a ping. */
  private heardAt = Date.now();
  private readonly watchdog: ReturnType<typeof setInterval>;
  /** The seek graph, shared by every screen watching it; subscribed while any is. */
  private readonly challenges = new Map<number, OpenChallenge>();
  private readonly challengeListeners = new Set<(challenges: ReadonlyArray<OpenChallenge>) => void>();
  private challengesLoaded = false;

  constructor(rest: RestClient, socket: OgsSocket, profile: ProfileReads) {
    this.rest = rest;
    this.profile = profile;
    this.socket = socket;
    // GobanSocket reconnects when its socket closes, but not when the socket hangs instead: one
    // stuck opening, or open on a network that's gone. Closing such a socket makes it reconnect.
    const heard = (): void => {
      this.heardAt = Date.now();
    };
    socket.on('connect', heard);
    socket.on('latency', heard);
    this.watchdog = setInterval(() => {
      if (Date.now() - this.heardAt > SOCKET_SILENT_MS) {
        this.restartSocket();
      }
    }, SOCKET_SILENT_MS / 2);
  }

  networkBack(): void {
    if (this.socket.connected) {
      // Its answer, or the silence, tells the watchdog whether it survived the network change.
      this.socket.ping();
    } else {
      this.restartSocket();
    }
  }

  private restartSocket(): void {
    this.heardAt = Date.now();
    // oxlint-disable-next-line quality/no-chained-type-assertions -- GobanSocket keeps its WebSocket private and offers no way to restart it; closing the WebSocket is what makes it reconnect.
    (this.socket as unknown as { socket?: WebSocket }).socket?.close();
  }

  async activeGames(): Promise<Array<GameSummary>> {
    const overview = await this.rest<{ active_games?: Array<WireActiveGame> }>('ui/overview');
    return (overview.active_games ?? []).map(summaryFrom);
  }

  player(playerId: number): Promise<PlayerDetails> {
    return this.profile.player(playerId);
  }

  ratingHistory(playerId: number): Promise<RatingHistory> {
    return this.profile.ratingHistory(playerId);
  }

  finishedTally(playerId: number, ranked?: boolean): Promise<FinishedTally> {
    return this.profile.finishedTally(playerId, ranked);
  }

  async finishedGames(playerId: number, page: number, pageSize: number): Promise<FinishedGamesPage> {
    const query = `ended__isnull=false&ordering=-ended&page_size=${pageSize}&page=${page}`;
    return finishedPageFrom(await this.rest<WireGamesPage>(`players/${playerId}/games/?${query}`));
  }

  async gameRecord(gameId: number): Promise<GameRecord> {
    const game = await this.rest<{ gamedata?: WireGameData }>(`games/${gameId}`);
    if (!game.gamedata) {
      throw new SignInError('server-error', `OGS sent game ${gameId} without its moves.`);
    }
    return recordFromGameData(game.gamedata);
  }

  watchActiveGames(listener: (game: GameSummary) => void): () => void {
    const handler = (game: WireActiveGame): void => listener(summaryFrom(game));
    // oxlint-disable-next-line typescript/no-explicit-any -- GobanSocket types active_game with its own GameListEntry; WireActiveGame is the subset read here.
    this.socket.on('active_game', handler as any);
    // oxlint-disable-next-line typescript/no-explicit-any -- As above.
    return () => this.socket.off('active_game', handler as any);
  }

  openGame(gameId: number, listener: (update: GameUpdate) => void): GameChannel {
    return new LiveGame(this.socket, gameId, listener);
  }

  watchOpenChallenges(listener: (challenges: ReadonlyArray<OpenChallenge>) => void): () => void {
    this.challengeListeners.add(listener);
    if (this.challengeListeners.size === 1) {
      // oxlint-disable-next-line typescript/no-explicit-any -- GobanSocket types seekgraph/global with its own messages; WireSeekEntry is the subset read here.
      this.socket.on('seekgraph/global', this.seekGraphChanged as any);
      this.socket.on('connect', this.joinSeekGraph);
      if (this.socket.connected) {
        this.joinSeekGraph();
      }
    } else if (this.challengesLoaded) {
      listener([...this.challenges.values()]);
    }
    return () => {
      if (!this.challengeListeners.delete(listener) || this.challengeListeners.size > 0) {
        return;
      }
      // oxlint-disable-next-line typescript/no-explicit-any -- As above.
      this.socket.off('seekgraph/global', this.seekGraphChanged as any);
      this.socket.off('connect', this.joinSeekGraph);
      this.socket.send('seek_graph/disconnect', { channel: 'global' });
      this.challenges.clear();
      this.challengesLoaded = false;
    };
  }

  // Joining makes OGS send every open challenge; it's sent again after every reconnect, so the
  // old list goes.
  private readonly joinSeekGraph = (): void => {
    this.challenges.clear();
    this.socket.send('seek_graph/connect', { channel: 'global' });
  };

  private readonly seekGraphChanged = (entries: Array<WireSeekEntry>): void => {
    for (const entry of entries) {
      const change = seekEntryChange(entry);
      if ('remove' in change) {
        this.challenges.delete(change.remove);
      } else {
        this.challenges.set(change.add.id, change.add);
      }
    }
    this.challengesLoaded = true;
    const list = [...this.challenges.values()];
    for (const listener of this.challengeListeners) {
      listener(list);
    }
  };

  async acceptChallenge(challengeId: number): Promise<void> {
    await this.rest(`challenges/${challengeId}/accept`, { method: 'POST', body: {} });
  }

  async createChallenge(challenge: NewChallenge): Promise<CreatedChallenge> {
    return createdFrom(await this.rest<WireCreatedChallenge>('challenges', { method: 'POST', body: challengeBody(challenge) }));
  }

  async withdrawChallenge(challengeId: number): Promise<void> {
    await this.rest(`challenges/${challengeId}`, { method: 'DELETE' });
  }

  serverNow(): number {
    return Date.now() - this.socket.clock_drift;
  }

  close(): void {
    clearInterval(this.watchdog);
    this.socket.disconnect();
  }
}

/** Folds OGS's game events into whole records, and turns commands into OGS messages. */
class LiveGame implements GameChannel {
  private readonly socket: OgsSocket;
  private readonly gameId: number;
  private readonly listener: (update: GameUpdate) => void;
  /** The last gamedata, kept up to date with move, phase and removed-stone events. */
  private data: WireGameData | null = null;
  private readonly subscriptions: Array<[string, (message: never) => void]>;

  constructor(socket: OgsSocket, gameId: number, listener: (update: GameUpdate) => void) {
    this.socket = socket;
    this.gameId = gameId;
    this.listener = listener;
    const event = (name: string): string => `game/${gameId}/${name}`;
    this.subscriptions = [
      [event('gamedata'), (data: WireGameData) => this.update(data)],
      // Every move comes from the server, ours included (it echoes them), so each is appended as
      // it arrives, as OGS's own client does. A reconnect sends the whole gamedata again.
      [event('move'), ({ move }: { move: WireMove }) => this.change(data => ({ ...data, moves: [...data.moves, move] }))],
      [event('phase'), (phase: WirePhase) => this.change(data => ({ ...data, phase }))],
      [
        event('removed_stones'),
        (message: { all_removed?: string }) => {
          if (message.all_removed !== undefined) {
            const removed = message.all_removed;
            this.change(data => ({ ...data, removed }));
          }
        },
      ],
      [
        event('removed_stones_accepted'),
        (message: { phase: WirePhase; stones: string; winner: number; outcome: string }) =>
          this.change(data => ({ ...data, phase: message.phase, removed: message.stones, winner: message.winner, outcome: message.outcome })),
      ],
      [event('clock'), (clock: WireClock) => this.listener({ kind: 'clock', clock: clockFrom(clock) })],
      [event('error'), (reason: string) => this.listener({ kind: 'refused', reason })],
      [
        event('chat'),
        (message: WireChatMessage) => {
          const line = chatFrom(message);
          if (line) {
            this.listener({ kind: 'chat', message: line });
          }
        },
      ],
      [event('chat/remove'), ({ chat_ids }: { chat_ids: Array<string> }) => this.listener({ kind: 'chat-removed', ids: chat_ids })],
      [event('reset-chats'), () => this.listener({ kind: 'chat-reset' })],
    ];
    for (const [name, handler] of this.subscriptions) {
      // oxlint-disable-next-line typescript/no-explicit-any -- Event names built from the game id can't be checked against GobanSocket's typed keys.
      socket.on(name as any, handler as any);
    }
    socket.on('connect', this.join);
    if (socket.connected) {
      this.join();
    }
  }

  // Joining makes the server send gamedata, then the chat log; both are sent again after every reconnect.
  private readonly join = (): void => {
    this.socket.send('game/connect', { game_id: this.gameId, chat: true });
  };

  private change(edit: (data: WireGameData) => WireGameData): void {
    if (this.data) {
      this.update(edit(this.data));
    }
  }

  private update(data: WireGameData): void {
    this.data = data;
    const unsupported = unsupportedReason(data);
    if (unsupported) {
      this.listener({ kind: 'unsupported', reason: unsupported });
      return;
    }
    this.listener({ kind: 'record', record: recordFromGameData(data) });
  }

  play(point: Point): void {
    this.socket.send('game/move', { game_id: this.gameId, move: encodePoint(point) });
  }

  pass(): void {
    this.socket.send('game/move', { game_id: this.gameId, move: PASS_MOVE });
  }

  resign(): void {
    this.socket.send('game/resign', { game_id: this.gameId });
  }

  markStones(points: ReadonlyArray<Point>, dead: boolean): void {
    this.socket.send('game/removed_stones/set', { game_id: this.gameId, removed: dead, stones: encodePoints(points) });
  }

  acceptScore(): void {
    // Japanese strict seki mode is a relic; OGS's own client always sends false.
    this.socket.send('game/removed_stones/accept', { game_id: this.gameId, stones: this.data?.removed ?? '', strict_seki_mode: false });
  }

  resumePlay(): void {
    this.socket.send('game/removed_stones/reject', { game_id: this.gameId });
  }

  chat(text: string, move: number): void {
    this.socket.send('game/chat', { game_id: this.gameId, type: PLAYERS_CHAT, move_number: move, body: text });
  }

  close(): void {
    for (const [name, handler] of this.subscriptions) {
      // oxlint-disable-next-line typescript/no-explicit-any -- As in the constructor.
      this.socket.off(name as any, handler as any);
    }
    this.socket.off('connect', this.join);
    this.socket.send('game/disconnect', { game_id: this.gameId });
  }
}
