// A signed-in connection to OGS: REST calls and the live socket behind one small interface. It
// hides the protocol: message names, point encoding, JWTs and their renewal, reconnecting and
// rejoining games, and OGS's piecemeal game events, which it folds into whole game records.
// goban-engine is a CommonJS bundle: Node sees only its default export (Vite sees both).
import gobanEngine from 'goban-engine';
import type { GobanSocket as OgsSocket } from 'goban-engine';
import type { GameClock } from '../game/clock.ts';
import type { GameRecord, GameSummary, Player, Point } from '../game/game-record.ts';
import type { Platform } from '../platform.ts';
import {
  clockFrom,
  encodePoint,
  encodePoints,
  PASS_MOVE,
  recordFromGameData,
  summaryFrom,
  unsupportedReason,
} from './wire-format.ts';
import type { WireActiveGame, WireClock, WireGameData, WireMove, WirePhase } from './wire-format.ts';

const { GobanSocket } = gobanEngine;
const SERVER = 'https://online-go.com';
const SOCKET_URL = 'wss://online-go.com';

export type SignInProblem = 'no-token' | 'token-refused' | 'server-error';

export class SignInError extends Error {
  readonly problem: SignInProblem;
  constructor(problem: SignInProblem, message: string) {
    super(message);
    this.name = 'SignInError';
    this.problem = problem;
  }
}

/** What a game channel reports: a whole new record, a clock, or a refusal of something we sent. */
export type GameUpdate =
  | { readonly kind: 'record'; readonly record: GameRecord }
  | { readonly kind: 'unsupported'; readonly reason: string }
  | { readonly kind: 'clock'; readonly clock: GameClock }
  | { readonly kind: 'refused'; readonly reason: string };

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
  close(): void;
}

export interface OgsConnection {
  readonly me: Player;
  /** My games that haven't finished. */
  activeGames(): Promise<Array<GameSummary>>;
  /** Changes to my games as they happen. Returns a function that stops listening. */
  watchActiveGames(listener: (game: GameSummary) => void): () => void;
  openGame(gameId: number, listener: (update: GameUpdate) => void): GameChannel;
  /** Now, on the server's clock, measured from the socket's pings. */
  serverNow(): number;
  close(): void;
}

/** Checks the token with OGS and opens the socket. */
export async function signIn(platform: Platform): Promise<OgsConnection> {
  const token = platform.readToken();
  if (!token) {
    throw new SignInError('no-token', 'No OGS token yet. Paste one in Settings.');
  }
  const rest = restClient(token);
  const config = await rest<{ user?: { id: number; username: string; anonymous?: boolean }; user_jwt?: string }>('ui/config');
  // OGS answers an unknown token as it would a guest, rather than refusing it.
  if (!config.user || config.user.anonymous || !config.user_jwt) {
    throw new SignInError('token-refused', 'OGS did not recognise the token (it treated you as a guest). Paste a fresh one.');
  }
  const me: Player = { id: config.user.id, name: config.user.username };
  platform.rememberUserId(me.id);
  return new Connection(me, rest, openSocket(platform, config.user_jwt));
}

type RestClient = <T>(path: string) => Promise<T>;

function restClient(token: string): RestClient {
  return async <T>(path: string): Promise<T> => {
    let response: Response;
    try {
      response = await fetch(`${SERVER}/api/v1/${path}`, { headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' } });
    } catch {
      throw new SignInError('server-error', "Can't reach OGS. Check the connection.");
    }
    if (response.status === 401 || response.status === 403) {
      throw new SignInError('token-refused', 'OGS refused the token. Paste a new one in Settings.');
    }
    if (!response.ok) {
      throw new SignInError('server-error', `OGS answered ${response.status} for ${path}.`);
    }
    return response.json() as Promise<T>;
  };
}

function openSocket(platform: Platform, jwt: string): OgsSocket {
  const socket = new GobanSocket(SOCKET_URL);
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

class Connection implements OgsConnection {
  readonly me: Player;
  private readonly rest: RestClient;
  private readonly socket: OgsSocket;

  constructor(me: Player, rest: RestClient, socket: OgsSocket) {
    this.me = me;
    this.rest = rest;
    this.socket = socket;
  }

  async activeGames(): Promise<Array<GameSummary>> {
    const overview = await this.rest<{ active_games?: Array<WireActiveGame> }>('ui/overview');
    return (overview.active_games ?? []).map(summaryFrom);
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

  serverNow(): number {
    return Date.now() - this.socket.clock_drift;
  }

  close(): void {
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

  // Joining makes the server send gamedata; it's sent again after every reconnect.
  private readonly join = (): void => {
    this.socket.send('game/connect', { game_id: this.gameId, chat: false });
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

  close(): void {
    for (const [name, handler] of this.subscriptions) {
      // oxlint-disable-next-line typescript/no-explicit-any -- As in the constructor.
      this.socket.off(name as any, handler as any);
    }
    this.socket.off('connect', this.join);
    this.socket.send('game/disconnect', { game_id: this.gameId });
  }
}
