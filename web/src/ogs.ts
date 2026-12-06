import { GobanSocket } from 'goban-engine';
import { appVersion, deviceId, getToken, setUserId } from './native.ts';

const HOST = 'https://online-go.com';
const SOCKET_URL = 'wss://online-go.com';

export class OgsError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'OgsError';
    this.status = status;
  }
}

async function get<T>(path: string): Promise<T> {
  const token = getToken();
  if (!token) {
    throw new OgsError('No OGS token yet. Paste one in Settings.', 401);
  }
  const response = await fetch(`${HOST}/api/v1/${path}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
  });
  if (!response.ok) {
    const reason = response.status === 401 ? 'OGS refused the token. Paste a new one in Settings.' : `OGS answered ${response.status} for ${path}.`;
    throw new OgsError(reason, response.status);
  }
  return response.json() as Promise<T>;
}

export interface Player {
  id: number;
  username: string;
  ranking?: number;
}

interface UiConfig {
  user?: Player & { anonymous?: boolean };
  user_jwt?: string;
}

/** One of my games as /ui/overview and the socket's active_game describe it. Fields vary between the two, so most are optional. */
export interface ActiveGame {
  id: number;
  name?: string;
  width: number;
  height: number;
  phase?: string;
  player_to_move?: number;
  time_per_move?: number;
  black: Player;
  white: Player;
  json?: { phase?: string; clock?: { current_player?: number }; player_to_move?: number };
}

export function playerToMove(game: ActiveGame): number | undefined {
  return game.player_to_move ?? game.json?.clock?.current_player ?? game.json?.player_to_move;
}

export function phaseOf(game: ActiveGame): string {
  return game.phase ?? game.json?.phase ?? 'play';
}

export async function fetchActiveGames(): Promise<Array<ActiveGame>> {
  const overview = await get<{ active_games?: Array<ActiveGame> }>('ui/overview');
  return overview.active_games ?? [];
}

export interface Session {
  me: Player;
  socket: GobanSocket;
}

let session: Promise<Session> | null = null;

/** Checks the token, then opens the socket and authenticates it. One session is shared by every screen. */
export function connect(): Promise<Session> {
  session ??= open().catch((error: unknown) => {
    session = null;
    throw error;
  });
  return session;
}

/** Closes the session, so the next connect uses the token in Settings. */
export function disconnect(): void {
  void session?.then(s => s.socket.disconnect()).catch(() => {});
  session = null;
}

async function open(): Promise<Session> {
  const config = await get<UiConfig>('ui/config');
  const user = config.user;
  if (!user || user.anonymous || !config.user_jwt) {
    // OGS answers an unknown token as it would a guest, rather than refusing it.
    throw new OgsError('OGS did not recognise the token (it treated you as a guest). Paste a fresh one.', 401);
  }
  setUserId(user.id);

  const socket = new GobanSocket(SOCKET_URL);
  const authentication = {
    jwt: config.user_jwt,
    device_id: deviceId(),
    user_agent: navigator.userAgent,
    language: 'en',
    client: 'kimyou',
    client_version: appVersion(),
  };
  // GobanSocket sends this again by itself after every reconnect.
  socket.authenticate(authentication);
  // OGS sends a new JWT when the old one is about to expire.
  socket.on('user/jwt', jwt => socket.authenticate({ ...authentication, jwt }));
  return { me: { id: user.id, username: user.username }, socket };
}

/** Server time in ms, using the drift GobanSocket measures with its pings. */
export function serverNow(socket: GobanSocket): number {
  return Date.now() - socket.clock_drift;
}
