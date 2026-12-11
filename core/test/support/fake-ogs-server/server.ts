// A fake OGS that speaks OGS's own API over the network: the REST calls the app makes (core and
// Kotlin both), the termination API's rating history, OAuth's token endpoints, and the live socket
// (goban-engine's JSON arrays). Point the app at it to see it with made-up data and nothing at
// stake: tools/fake-ogs.ts runs it, `just fake-ogs` and `just device fake` use it. The answers
// copy the shapes of OGS's real ones (as of December 2026), with the fields the app reads and the
// ones around them. A request it doesn't know is logged as UNMIRRORED and answered 404, so a call
// the app starts making shows up here.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { inOrder, NO_LATENCY } from './latency.ts';
import type { Latency } from './latency.ts';
import { acceptWebSocket } from './websocket.ts';
import type { SocketPeer } from './websocket.ts';
import { createWorld, rankingOf, TIME } from './world.ts';
import type { CreateBody, FakeChallenge, FakeChatLine, FakeGame, FakePlayer, World, WorldOptions } from './world.ts';
import type {
  WireActiveGame,
  WireChatMessage,
  WireClock,
  WireFinishedGame,
  WireGameData,
  WireGamesPage,
  WirePlayer,
  WireSeekChallenge,
} from '../../../src/ogs/wire-format.ts';

export interface FakeOgs {
  /** Where it listens, e.g. http://127.0.0.1:8090: the app's OGS address. */
  readonly url: string;
  readonly world: World;
  /** Every request as "GET /api/v1/ui/overview", and socket messages as "socket game/move". */
  readonly log: Array<string>;
  close(): Promise<void>;
}

/** Tokens the fake hands out and takes. Any token starting with this is the signed-in tester's. */
export const FAKE_TOKEN_PREFIX = 'fake-';

/** The redirects registered with Myoshu's OAuth application on OGS: the app's, and just login's. */
export const REDIRECT_URIS: ReadonlyArray<string> = ['https://myoshu.kirang.in/oauth', 'http://127.0.0.1:8765/callback'];

export interface FakeOgsOptions extends WorldOptions {
  port?: number;
  host?: string;
  quiet?: boolean;
  /** How long answers and socket messages take; none by default (tests). prodLatency() is OGS's. */
  latency?: Latency;
}

export async function startFakeOgs(options: FakeOgsOptions = {}): Promise<FakeOgs> {
  const world = createWorld(options);
  const latency = options.latency ?? NO_LATENCY;
  // Answers and messages still on their way, cancelled by close().
  const timers = new Set<ReturnType<typeof setTimeout>>();
  const wait = (ms: number): Promise<void> =>
    new Promise(resolve => {
      const timer = setTimeout(() => {
        timers.delete(timer);
        resolve();
      }, ms);
      timers.add(timer);
    });
  const log: Array<string> = [];
  const note = (line: string): void => {
    log.push(line);
    if (!options.quiet) {
      // oxlint-disable-next-line no-console -- The fake's log is what tools/fake-ogs.ts shows.
      console.log(line);
    }
  };
  let issued = 0;
  /** Codes handed out by /oauth2/authorize/, until they're exchanged for tokens. */
  const codes = new Map<string, { challenge: string; redirect: string }>();

  // ── REST ──

  const server = createServer((request, response) => {
    void handle(request, response).catch((error: unknown) => {
      note(`ERROR ${request.method} ${request.url}: ${error instanceof Error ? error.message : String(error)}`);
      send(response, 500, { detail: 'The fake OGS failed; see its log.' });
    });
  });

  async function handle(request: IncomingMessage, response: ServerResponse): Promise<void> {
    const url = new URL(request.url ?? '/', 'http://fake');
    const method = request.method ?? 'GET';
    const path = url.pathname;
    const delay = latency.request(method, path, url.search);
    if (delay > 0) {
      await wait(delay);
    }
    if (method === 'OPTIONS') {
      // CORS preflight: the app's page is at another origin, and sends Authorization.
      response.writeHead(204, corsHeaders());
      response.end();
      return;
    }
    const me = signedIn(request);
    const known = route(method, path);
    note(`${method} ${path}${url.search}${delay > 0 ? `  +${delay} ms` : ''}${known ? '' : '  UNMIRRORED'}`);

    if (method === 'GET' && path === '/oauth2/authorize/') {
      // OGS asks the person to authorize Myoshu; the fake's tester always does, at once.
      const query = url.searchParams;
      const redirect = query.get('redirect_uri') ?? '';
      const challenge = query.get('code_challenge');
      const state = query.get('state');
      if (!REDIRECT_URIS.includes(redirect) || query.get('response_type') !== 'code' || query.get('code_challenge_method') !== 'S256' || !challenge || state === null) {
        // OGS shows an error page rather than redirecting to an address it doesn't know.
        send(response, 400, { error: 'invalid_request' });
        return;
      }
      const code = `${FAKE_TOKEN_PREFIX}code-${randomUUID()}`;
      codes.set(code, { challenge, redirect });
      const target = new URL(redirect);
      target.searchParams.set('code', code);
      target.searchParams.set('state', state);
      response.writeHead(302, { Location: target.toString() });
      response.end();
      return;
    }
    if (method === 'POST' && path === '/oauth2/token/') {
      const form = new URLSearchParams(await body(request));
      const grant = form.get('grant_type');
      const refresh = form.get('refresh_token') ?? '';
      if (grant === 'refresh_token' && !refresh.startsWith(FAKE_TOKEN_PREFIX)) {
        send(response, 400, { error: 'invalid_grant', error_description: 'Invalid refresh token' });
        return;
      }
      if (grant === 'authorization_code') {
        const code = form.get('code') ?? '';
        const granted = codes.get(code);
        codes.delete(code);
        const verified = createHash('sha256').update(form.get('code_verifier') ?? '').digest('base64url') === granted?.challenge;
        if (!granted || !verified || form.get('redirect_uri') !== granted.redirect) {
          send(response, 400, { error: 'invalid_grant', error_description: 'Invalid code, verifier or redirect' });
          return;
        }
      }
      issued += 1;
      send(response, 200, {
        access_token: `${FAKE_TOKEN_PREFIX}access-${issued}`,
        refresh_token: `${FAKE_TOKEN_PREFIX}refresh-${issued}`,
        expires_in: 30 * 86_400,
        token_type: 'Bearer',
        scope: 'read write',
      });
      return;
    }
    if (method === 'POST' && path === '/oauth2/revoke_token/') {
      await body(request);
      send(response, 200, {});
      return;
    }
    if (method === 'GET' && path === '/api/v1/ui/config') {
      // Like OGS, an unknown token is a guest rather than a refusal.
      send(response, 200, me ? { user: userOf(me), user_jwt: `${FAKE_TOKEN_PREFIX}jwt`, version: 'fake' } : { user: { id: 0, username: 'Guest', anonymous: true }, anonymous: true });
      return;
    }
    let match: RegExpExecArray | null;
    if (method === 'GET' && (match = /^\/termination-api\/player\/(\d+)\/v5-rating-history$/.exec(path))) {
      // OGS's termination API sends no CORS headers; the fake does, as the app's WebView adds them.
      response.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8', ...corsHeaders() });
      response.end(historyTsv(Number(match[1])));
      return;
    }
    if (method === 'GET' && (match = /^\/api\/v1\/games\/(\d+)\/sgf$/.exec(path))) {
      // Public for a finished game; OGS wants a sign-in for one in play.
      const game = world.games.get(Number(match[1]));
      if (!game) {
        send(response, 404, { detail: 'Not found.' });
      } else if (game.phase !== 'finished' && !me) {
        response.writeHead(403, { 'Content-Type': 'application/x-go-sgf; charset=utf-8', ...corsHeaders() });
        response.end('Sign in to download SGF of in-progress games');
      } else {
        world.prepare(game);
        const name = `${game.id}-${game.moves.length}-${game.white.username}-${game.black.username}.sgf`;
        response.writeHead(200, {
          'Content-Type': 'application/x-go-sgf; charset=utf-8',
          'Content-Disposition': `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
          ...corsHeaders(),
        });
        response.end(sgfOf(game));
      }
      return;
    }
    // Players and their games are public on OGS; the rest needs a token.
    if (!me && path.startsWith('/api/v1/') && !path.startsWith('/api/v1/players/')) {
      send(response, 401, { detail: 'Authentication credentials were not provided.' });
      return;
    }
    if (method === 'GET' && path === '/api/v1/ui/overview') {
      const active = [...world.games.values()].filter(g => g.phase !== 'finished' && isMine(g));
      send(response, 200, { active_games: active.map(overviewEntry), challenges: [] });
      return;
    }
    if (method === 'GET' && (match = /^\/api\/v1\/players\/(\d+)$/.exec(path))) {
      const player = world.players.get(Number(match[1]));
      if (player) {
        send(response, 200, playerJson(player));
      } else {
        send(response, 404, { detail: 'Not found.' });
      }
      return;
    }
    if (method === 'GET' && (match = /^\/api\/v1\/games\/(\d+)$/.exec(path))) {
      // OGS's game detail carries the gamedata the socket would send.
      const game = world.games.get(Number(match[1]));
      if (game) {
        send(response, 200, { id: game.id, gamedata: gameData(game) });
      } else {
        send(response, 404, { detail: 'Not found.' });
      }
      return;
    }
    if (method === 'GET' && (match = /^\/api\/v1\/players\/(\d+)\/games\/?$/.exec(path))) {
      send(response, 200, gamesPage(Number(match[1]), url));
      return;
    }
    if (method === 'POST' && path === '/api/v1/challenges') {
      const created = world.createChallenge(me ?? world.me, JSON.parse((await body(request)) || '{}') as CreateBody);
      send(response, 200, { status: 'ok', challenge: created.id, game: created.gameId });
      return;
    }
    if (method === 'POST' && (match = /^\/api\/v1\/challenges\/(\d+)\/accept$/.exec(path))) {
      await body(request);
      const accepted = world.acceptChallenge(Number(match[1]), (me ?? world.me).id);
      if (typeof accepted === 'string') {
        send(response, 400, { error: accepted });
      } else {
        send(response, 200, { id: accepted.id, game: accepted.id });
      }
      return;
    }
    if (method === 'DELETE' && (match = /^\/api\/v1\/challenges\/(\d+)$/.exec(path))) {
      const refused = world.withdrawChallenge(Number(match[1]), (me ?? world.me).id);
      if (refused) {
        send(response, 404, { detail: refused });
      } else {
        response.writeHead(204, corsHeaders());
        response.end();
      }
      return;
    }
    send(response, 404, { detail: 'Not found.' });
  }

  const signedIn = (request: IncomingMessage): FakePlayer | null => {
    const token = /^Bearer (.+)$/.exec(request.headers.authorization ?? '')?.[1] ?? '';
    return token.startsWith(FAKE_TOKEN_PREFIX) ? world.me : null;
  };
  const isMine = (game: FakeGame): boolean => game.black.id === world.me.id || game.white.id === world.me.id;

  /** game/:id/gamedata. */
  const gameData = (game: FakeGame): WireGameData => {
    world.prepare(game);
    const data = {
      game_id: game.id,
      game_name: game.name,
      width: game.size,
      height: game.size,
      rules: 'japanese',
      komi: game.komi,
      handicap: 0,
      free_handicap_placement: false,
      initial_player: 'black',
      initial_state: { black: '', white: '' },
      moves: game.moves,
      phase: game.phase,
      black_player_id: game.black.id,
      white_player_id: game.white.id,
      players: { black: nameOf(game.black), white: nameOf(game.white) },
      removed: game.removed,
    } satisfies WireGameData;
    if (game.phase !== 'finished') {
      return data;
    }
    return { ...data, winner: game.winner ?? 0, outcome: game.outcome, end_time: Math.floor((game.ended ?? Date.now()) / 1000) };
  };

  /** One of /api/v1/ui/overview's active_games: the game's data is in `json`. */
  const overviewEntry = (game: FakeGame) =>
    ({
      id: game.id,
      phase: game.phase,
      name: game.name,
      player_to_move: toMove(game).id,
      width: game.size,
      height: game.size,
      black: nameOf(game.black),
      white: nameOf(game.white),
      json: {
        phase: game.phase,
        player_to_move: toMove(game).id,
        moves: gameData(game).moves,
        clock: clockOf(game),
        pause_control: game.pausedForWeekend ? { weekend: true } : {},
      },
    }) satisfies WireActiveGame;

  /** /api/v1/players/:id/games with OGS's filters, ordering and pages. */
  const gamesPage = (playerId: number, url: URL): WireGamesPage => {
    const q = url.searchParams;
    const flag = (name: string): boolean | null => (q.has(name) ? q.get(name) === 'true' || q.get(name) === '1' : null);
    const endedIsNull = flag('ended__isnull');
    const annulled = flag('annulled');
    const ranked = flag('ranked');
    let list = [...world.games.values()].filter(g => g.black.id === playerId || g.white.id === playerId);
    if (endedIsNull !== null) {
      list = list.filter(g => (g.ended === null) === endedIsNull);
    }
    if (annulled !== null) {
      list = list.filter(g => g.annulled === annulled);
    }
    if (ranked !== null) {
      list = list.filter(g => g.ranked === ranked);
    }
    const ordering = q.get('ordering') ?? '-id';
    const key = ordering.replace(/^-/, '');
    const value = (g: FakeGame): number => (key === 'ended' ? (g.ended ?? 0) : key === 'started' ? g.started : g.id);
    list.sort((a, b) => (ordering.startsWith('-') ? value(b) - value(a) : value(a) - value(b)));
    const size = Math.max(1, Math.min(100, Number(q.get('page_size') ?? 10) || 10));
    const page = Math.max(1, Number(q.get('page') ?? 1) || 1);
    const pageUrl = (n: number): string => {
      const next = new URL(url);
      next.searchParams.set('page', String(n));
      return `${base()}${next.pathname}${next.search}`;
    };
    return {
      count: list.length,
      next: page * size < list.length ? pageUrl(page + 1) : null,
      results: list.slice((page - 1) * size, page * size).map(
        g =>
          ({
            id: g.id,
            width: g.size,
            height: g.size,
            players: { black: nameOf(g.black), white: nameOf(g.white) },
            outcome: g.outcome,
            black_lost: g.ended !== null && g.winner !== null && g.winner !== g.black.id,
            white_lost: g.ended !== null && g.winner !== null && g.winner !== g.white.id,
            annulled: g.annulled,
            ended: g.ended === null ? null : new Date(g.ended).toISOString(),
          }) satisfies WireFinishedGame,
      ),
    };
  };

  /** /termination-api/player/:id/v5-rating-history: TSV, newest first, the starting rating last. */
  const historyTsv = (playerId: number): string => {
    const header = 'ended\tgame_id\tplayed_black\thandicap\trating\tdeviation\tvolatility\topponent_id\topponent_rating\topponent_deviation\toutcome\textra\tannulled\tresult';
    const start = `${Math.floor(world.joined / 1000)}\t0\t0\t0\t1500.00\t350.00\t0.060000\t0\t0.00\t0.00\t-1\t{"special":"initial rating"}\t0\t`;
    if (playerId !== world.me.id) {
      return `${header}\n${start}\n`;
    }
    const rows = world.history.toReversed().map(({ game, rating, deviation, opponentRating }) => {
      const black = game.black.id === world.me.id;
      const opponent = black ? game.white : game.black;
      return [
        Math.floor((game.ended ?? 0) / 1000),
        game.id,
        black ? 1 : 0,
        0,
        rating.toFixed(2),
        deviation.toFixed(2),
        '0.060000',
        opponent.id,
        opponentRating.toFixed(2),
        opponent.deviation.toFixed(2),
        game.winner === world.me.id ? 1 : 0,
        'null',
        0,
        game.outcome,
      ].join('\t');
    });
    return [header, ...rows, start].join('\n') + '\n';
  };

  // ── The socket ──

  interface Client {
    readonly peer: SocketPeer;
    /** Sends to the app after the socket's latency, in order. */
    readonly out: (deliver: () => void) => void;
    authenticated: boolean;
    readonly games: Set<number>;
    seekGraph: boolean;
  }
  const clients = new Set<Client>();

  const emit = (client: Client, event: string, data: unknown): void => {
    const text = JSON.stringify([event, data]);
    client.out(() => client.peer.send(text));
  };

  /** A chat line as game/:id/chat sends it, in the players' channel. */
  const chatEvent = (line: FakeChatLine): WireChatMessage => ({
    channel: 'main',
    line: {
      chat_id: line.id,
      body: line.text,
      date: Math.floor(line.date / 1000),
      move_number: line.move,
      player_id: line.playerId,
      username: world.players.get(line.playerId)?.username ?? '',
    },
  });

  const onMessage = (client: Client, text: string): void => {
    let message: unknown;
    try {
      message = JSON.parse(text);
    } catch {
      return;
    }
    if (!Array.isArray(message)) {
      return;
    }
    const [command, data, requestId] = message as [string, SocketData | undefined, number | undefined];
    if (command !== 'net/ping') {
      note(`socket ${command}`);
    }
    const reply = (result: unknown, error?: unknown): void => {
      if (typeof requestId === 'number') {
        const text = JSON.stringify([requestId, result, error]);
        client.out(() => client.peer.send(text));
      }
    };
    const gameId = Number(data?.game_id);
    const refuse = (reason: string | null): void => {
      if (reason) {
        emit(client, `game/${gameId}/error`, reason);
      }
    };
    const me = world.me.id;
    switch (command) {
      case 'net/ping':
        emit(client, 'net/pong', { client: data?.client, server: Date.now() });
        return;
      case 'authenticate':
        client.authenticated = typeof data?.jwt === 'string' && data.jwt.startsWith(FAKE_TOKEN_PREFIX);
        reply({ id: client.authenticated ? me : 0 });
        return;
      case 'game/connect': {
        const game = world.games.get(gameId);
        if (!game) {
          refuse('Game not found');
          return;
        }
        client.games.add(gameId);
        emit(client, `game/${gameId}/gamedata`, gameData(game));
        emit(client, `game/${gameId}/clock`, clockOf(game));
        // With chat asked for, the log follows, a line at a time.
        if (data?.chat === true) {
          for (const line of game.chat) {
            emit(client, `game/${gameId}/chat`, chatEvent(line));
          }
        }
        return;
      }
      case 'game/chat':
        if (data?.type !== 'main') {
          refuse('Only the players’ chat is mirrored');
          return;
        }
        refuse(client.authenticated ? world.say(gameId, me, String(data.body ?? ''), Number(data.move_number)) : 'Not signed in');
        return;
      case 'game/disconnect':
        client.games.delete(gameId);
        return;
      case 'game/move': {
        const move = String(data?.move ?? '');
        const point = move === '..' ? null : { x: 'abcdefghijklmnopqrstuvwxyz'.indexOf(move.charAt(0)), y: 'abcdefghijklmnopqrstuvwxyz'.indexOf(move.charAt(1)) };
        refuse(client.authenticated ? world.move(gameId, me, point) : 'Not signed in');
        return;
      }
      case 'game/resign':
        refuse(client.authenticated ? world.resign(gameId, me) : 'Not signed in');
        return;
      case 'game/removed_stones/set':
        refuse(client.authenticated ? world.setRemoved(gameId, me, String(data?.stones ?? ''), data?.removed === true) : 'Not signed in');
        return;
      case 'game/removed_stones/accept':
        refuse(client.authenticated ? world.acceptRemoved(gameId, me) : 'Not signed in');
        return;
      case 'game/removed_stones/reject':
        refuse(client.authenticated ? world.rejectRemoved(gameId, me) : 'Not signed in');
        return;
      case 'seek_graph/connect':
        client.seekGraph = true;
        emit(client, 'seekgraph/global', [...world.challenges.values()].map(seekEntry));
        return;
      case 'seek_graph/disconnect':
        client.seekGraph = false;
        return;
      default:
        note(`socket ${command}  UNMIRRORED`);
    }
  };

  world.listen(event => {
    for (const client of clients) {
      switch (event.kind) {
        case 'move':
          if (client.games.has(event.game.id)) {
            emit(client, `game/${event.game.id}/move`, { game_id: event.game.id, move: event.move });
            emit(client, `game/${event.game.id}/clock`, clockOf(event.game));
          }
          break;
        case 'gamedata':
          if (client.games.has(event.game.id)) {
            emit(client, `game/${event.game.id}/gamedata`, gameData(event.game));
            emit(client, `game/${event.game.id}/phase`, event.game.phase);
          }
          break;
        case 'removed':
          if (client.games.has(event.game.id)) {
            emit(client, `game/${event.game.id}/removed_stones`, { removed: true, stones: event.game.removed, all_removed: event.game.removed });
          }
          break;
        case 'scored':
          if (client.games.has(event.game.id)) {
            emit(client, `game/${event.game.id}/removed_stones_accepted`, {
              player_id: world.me.id,
              stones: event.game.removed,
              phase: 'finished',
              winner: event.game.winner,
              outcome: event.game.outcome,
            });
          }
          break;
        case 'chat':
          if (client.games.has(event.game.id)) {
            emit(client, `game/${event.game.id}/chat`, chatEvent(event.line));
          }
          break;
        case 'activeGame':
          if (client.authenticated && isMine(event.game)) {
            emit(client, 'active_game', activeGameEvent(event.game));
          }
          break;
        case 'challengeAdded':
          if (client.seekGraph) {
            emit(client, 'seekgraph/global', [seekEntry(event.challenge)]);
          }
          break;
        case 'challengeGone':
          if (client.seekGraph) {
            emit(client, 'seekgraph/global', [event.started ? { challenge_id: event.challengeId, game_started: true } : { challenge_id: event.challengeId, delete: true }]);
          }
          break;
      }
    }
  });

  server.on('upgrade', (request, socket) => {
    note('socket connected');
    // What the app sends arrives after the latency too, in order.
    const received = inOrder(latency, timers);
    const client: Client = {
      out: inOrder(latency, timers),
      peer: acceptWebSocket(request, socket, {
        onMessage: (_peer, text) => received(() => onMessage(client, text)),
        onClose: () => {
          clients.delete(client);
          note('socket closed');
        },
      }),
      authenticated: false,
      games: new Set(),
      seekGraph: false,
    };
    clients.add(client);
  });

  await new Promise<void>(resolve => {
    server.listen(options.port ?? 0, options.host ?? '127.0.0.1', resolve);
  });
  const address = server.address() as AddressInfo;
  const base = (): string => `http://${options.host === '0.0.0.0' ? '127.0.0.1' : (options.host ?? '127.0.0.1')}:${address.port}`;

  return {
    url: base(),
    world,
    log,
    close() {
      world.close();
      for (const timer of timers) {
        clearTimeout(timer);
      }
      for (const client of clients) {
        client.peer.close();
      }
      return new Promise(resolve => {
        server.closeAllConnections();
        server.close(() => resolve());
      });
    },
  };
}

/** Socket messages' data, as far as the fake reads it. */
interface SocketData {
  readonly game_id?: number;
  readonly client?: number;
  readonly jwt?: string;
  readonly move?: string;
  readonly stones?: string;
  readonly removed?: boolean;
  readonly chat?: boolean;
  readonly type?: string;
  readonly move_number?: number;
  readonly body?: string;
}

/** Whether the fake answers this request; the rest are logged as UNMIRRORED. */
function route(method: string, path: string): boolean {
  const routes: ReadonlyArray<readonly [string, RegExp]> = [
    ['POST', /^\/oauth2\/(token|revoke_token)\/$/],
    ['GET', /^\/oauth2\/authorize\/$/],
    ['GET', /^\/api\/v1\/ui\/(config|overview)$/],
    ['GET', /^\/api\/v1\/players\/\d+(\/games\/?)?$/],
    ['GET', /^\/api\/v1\/games\/\d+(\/sgf)?$/],
    ['GET', /^\/termination-api\/player\/\d+\/v5-rating-history$/],
    ['POST', /^\/api\/v1\/challenges(\/\d+\/accept)?$/],
    ['DELETE', /^\/api\/v1\/challenges\/\d+$/],
  ];
  return routes.some(([m, pattern]) => m === method && pattern.test(path));
}

/** /api/v1/ui/config's user. */
function userOf(player: FakePlayer) {
  return {
    id: player.id,
    username: player.username,
    ranking: rankingOf(player.rating),
    anonymous: false,
    // No icon: the app shows the initial, as it does for OGS players without one.
    icon: '',
  };
}

function playerJson(player: FakePlayer) {
  return {
    id: player.id,
    username: player.username,
    country: player.country,
    icon: '',
    ranking: rankingOf(player.rating),
    professional: false,
    ratings: { overall: { rating: player.rating, deviation: player.deviation } },
  } satisfies WirePlayer;
}

/** SGF text, with `\\` and `]` escaped. */
function sgfText(value: string): string {
  return value.replaceAll(/[\\\]]/g, c => `\\${c}`);
}

/** An SGF point: letters from a, or empty for a pass. */
function sgfPoint(x: number, y: number): string {
  return x < 0 ? '' : String.fromCharCode(97 + x, 97 + y);
}

/** A game as OGS's /sgf sends it: its players, result and moves, and the chat as comments once it's over. */
function sgfOf(game: FakeGame): string {
  const result = (): string => {
    if (game.phase !== 'finished' || game.winner === null) {
      return '';
    }
    const colour = game.winner === game.black.id ? 'B' : 'W';
    const how = game.outcome === 'Resignation' ? 'R' : game.outcome === 'Timeout' ? 'T' : game.outcome.replace(' points', '');
    return `RE[${colour}+${how}]`;
  };
  const header = [
    'FF[4]',
    'CA[UTF-8]',
    'GM[1]',
    `DT[${new Date(game.started).toISOString().slice(0, 10)}]`,
    `GN[${sgfText(game.name)}]`,
    `PB[${sgfText(game.black.username)}]`,
    `PW[${sgfText(game.white.username)}]`,
    result(),
    `SZ[${game.size}]`,
    `KM[${game.komi}]`,
    'RU[Japanese]',
  ].join('');
  const said = (move: number): string => {
    if (game.phase !== 'finished') {
      return '';
    }
    const lines = game.chat.filter(line => line.move === move);
    const name = (id: number): string => (id === game.black.id ? game.black : game.white).username;
    return lines.length === 0 ? '' : `C[${lines.map(line => sgfText(`${name(line.playerId)}: ${line.text}`)).join('\n')}]`;
  };
  const moves = game.moves.map(([x, y], i) => `;${i % 2 === 0 ? 'B' : 'W'}[${sgfPoint(x, y)}]${said(i + 1)}`).join('');
  return `(;${header}${said(0)}${moves})\n`;
}

function nameOf(player: FakePlayer) {
  return { id: player.id, username: player.username };
}

function toMove(game: FakeGame): FakePlayer {
  return game.moves.length % 2 === 0 ? game.black : game.white;
}

/** game/:id/clock: Fischer, so each side has only thinking time. */
function clockOf(game: FakeGame) {
  const mover = toMove(game);
  const color = mover.id === game.black.id ? 'black' : 'white';
  const clock = {
    current_player: mover.id,
    black_player_id: game.black.id,
    white_player_id: game.white.id,
    last_move: game.lastMove,
    expiration: game.lastMove + game.thinking[color] * 1000,
    black_time: { thinking_time: game.thinking.black },
    white_time: { thinking_time: game.thinking.white },
  } satisfies WireClock;
  return game.pausedForWeekend ? { ...clock, paused_since: game.lastMove } : clock;
}

/** The socket's active_game: a summary with the move number and clock at the top level. */
function activeGameEvent(game: FakeGame) {
  return {
    id: game.id,
    phase: game.phase,
    name: game.name,
    player_to_move: toMove(game).id,
    width: game.size,
    height: game.size,
    move_number: game.moves.length,
    paused: game.pausedForWeekend,
    black: nameOf(game.black),
    white: nameOf(game.white),
    clock_expiration: clockOf(game).expiration,
  } satisfies WireActiveGame;
}

/** An open challenge in a seekgraph/global batch. */
function seekEntry(c: FakeChallenge) {
  return {
    challenge_id: c.id,
    game_id: c.gameId,
    user_id: c.creator.id,
    username: c.creator.username,
    rank: rankingOf(c.creator.rating),
    pro: 0,
    min_rank: c.minRank,
    max_rank: c.maxRank,
    name: c.name,
    ranked: c.ranked,
    handicap: c.handicap,
    komi: c.komi,
    rules: c.rules,
    width: c.size,
    height: c.size,
    challenger_color: c.creatorColor,
    time_control: c.timeControl,
    time_control_parameters: c.timeParameters,
    time_per_move: c.timeControl === 'byoyomi' ? 86_400 : TIME.increment,
    rengo: false,
    invite_only: false,
  } satisfies WireSeekChallenge;
}

function corsHeaders() {
  return {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type, Accept',
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
    // Chrome asks before a public page (the app's) calls a server on this computer.
    'Access-Control-Allow-Private-Network': 'true',
  } as const;
}

function send(response: ServerResponse, status: number, json: unknown): void {
  response.writeHead(status, { 'Content-Type': 'application/json', ...corsHeaders() });
  response.end(JSON.stringify(json));
}

function body(request: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Array<Buffer> = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    request.on('error', reject);
  });
}
