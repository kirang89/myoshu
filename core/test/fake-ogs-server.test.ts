// The core's real connection (REST over fetch, the socket over Node's WebSocket) against the fake
// OGS over the network: every call the core makes, answered in OGS's formats. If the core starts
// making a call the fake doesn't mirror, the last test fails with it.
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { AUTOMATIC_HANDICAP } from '../src/game/challenge.ts';
import type { OpenChallenge } from '../src/game/challenge.ts';
import type { ChatMessage } from '../src/game/chat.ts';
import type { GameRecord, GameSummary } from '../src/game/game-record.ts';
import { signIn } from '../src/ogs/connection.ts';
import type { GameUpdate, Session } from '../src/ogs/connection.ts';
import type { Platform } from '../src/platform.ts';
import { prodLatency } from './support/fake-ogs-server/latency.ts';
import { startFakeOgs } from './support/fake-ogs-server/server.ts';
import type { FakeOgs } from './support/fake-ogs-server/server.ts';
import type { FakeGame } from './support/fake-ogs-server/world.ts';

let ogs: FakeOgs;
let session: Session;

before(async () => {
  ogs = await startFakeOgs({ quiet: true, replyDelay: 30, acceptDelay: 0, now: Date.parse('2026-12-01T12:00:00Z') });
  const platform: Platform = {
    readToken: () => 'fake-test',
    tokenRefused: () => assert.fail('the fake refused the token'),
    deviceId: () => 'device',
    appVersion: () => 'test',
    ogsServer: () => ogs.url,
    loadStored: () => null,
    saveStored: () => {},
    removeStored: () => {},
    loadRecord: () => null,
    saveRecord: () => true,
  };
  session = await signIn(platform);
});

after(async () => {
  session.connection.close();
  await ogs.close();
});

/** Waits for the first value `poll` gives that isn't undefined. */
async function until<T>(poll: () => T | undefined, what: string): Promise<T> {
  for (let i = 0; i < 200; i++) {
    const value = poll();
    if (value !== undefined) {
      return value;
    }
    await new Promise(resolve => {
      setTimeout(resolve, 10);
    });
  }
  return assert.fail(`timed out waiting for ${what}`);
}

/** Opens a game and collects its records. */
function watch(gameId: number) {
  const records: Array<GameRecord> = [];
  const refusals: Array<string> = [];
  const channel = session.connection.openGame(gameId, (update: GameUpdate) => {
    if (update.kind === 'record') {
      records.push(update.record);
    } else if (update.kind === 'refused') {
      refusals.push(update.reason);
    }
  });
  return { records, refusals, channel };
}

test('signing in finds the tester', () => {
  assert.equal(session.me.name, 'tester');
  assert.equal(session.me.id, ogs.world.me.id);
});

test('my games in play come from the overview, with whose move it is', async () => {
  const games = await session.connection.activeGames();
  assert.equal(games.length, 6);
  const mine = games.filter(g => g.playerToMove === session.me.id && g.phase === 'playing');
  assert.equal(mine.length, 2);
  assert.ok(games.some(g => g.phase === 'scoring'));
  assert.ok(games.some(g => g.paused));
  assert.deepEqual(games.map(g => g.size).toSorted(), [13, 19, 19, 9, 9, 9]);
});

test('finished games come a page at a time', async () => {
  const first = await session.connection.finishedGames(session.me.id, 1, 20);
  assert.equal(first.games.length, 20);
  assert.equal(first.more, true);
  assert.equal(first.total, 160);
  const newest = first.games[0]?.result.ended ?? 0;
  assert.ok(first.games.every(g => (g.result.ended ?? 0) <= newest));
});

test('the profile reads: player, rating history (TSV) and finished counts', async () => {
  const player = await session.connection.player(session.me.id);
  assert.equal(player.name, 'tester');
  assert.equal(player.country, 'in');
  const history = await session.connection.ratingHistory(session.me.id);
  assert.equal(history.complete, true);
  assert.equal(history.games.length, ogs.world.history.length);
  assert.ok(history.games.some(g => g.ending === 'points') && history.games.some(g => g.ending === 'resign'));
  const tally = await session.connection.finishedTally(session.me.id);
  assert.equal(tally.count, [...ogs.world.games.values()].filter(g => g.ended !== null && !g.annulled).length);
  const ranked = await session.connection.finishedTally(session.me.id, true);
  assert.ok(ranked.count < tally.count);
});

test('a move is played, echoed, and answered by the opponent', async () => {
  const games = await session.connection.activeGames();
  const game = games.find(g => g.playerToMove === session.me.id && g.phase === 'playing' && g.size === 19) as GameSummary;
  const changes: Array<GameSummary> = [];
  const stop = session.connection.watchActiveGames(g => changes.push(g));
  const { records, refusals, channel } = watch(game.id);
  const start = await until(() => records[0], 'gamedata');
  assert.equal(start.moves.length, game.moveNumber);
  // An empty point near the middle.
  const taken = new Set(start.moves.flatMap(m => (m.point ? [`${m.point.x},${m.point.y}`] : [])));
  const point = [...Array(19 * 19).keys()].map(i => ({ x: i % 19, y: Math.floor(i / 19) })).find(p => p.x > 2 && p.y > 2 && !taken.has(`${p.x},${p.y}`));
  assert.ok(point);
  channel.play(point);
  const answered = await until(() => records.find(r => r.moves.length === start.moves.length + 2), "the opponent's answer");
  assert.deepEqual(answered.moves[start.moves.length]?.point, point);
  assert.deepEqual(refusals, []);
  // The socket's active_game says it's my move again.
  await until(() => changes.find(c => c.id === game.id && c.playerToMove === session.me.id && c.moveNumber === start.moves.length + 2), 'active_game');
  channel.close();
  stop();
});

test('a game being scored: marking stones and accepting finishes it on points', async () => {
  const games = await session.connection.activeGames();
  const game = games.find(g => g.phase === 'scoring') as GameSummary;
  const { records, channel } = watch(game.id);
  const start = await until(() => records[0], 'gamedata');
  assert.equal(start.phase, 'scoring');
  const stone = start.moves.find(m => m.point)?.point;
  assert.ok(stone);
  channel.markStones([stone], true);
  await until(() => records.find(r => r.deadStones.length > 0), 'removed stones');
  channel.acceptScore();
  const done = await until(() => records.find(r => r.phase === 'finished'), 'the result');
  assert.match(done.result?.reason ?? '', /points$/);
  channel.close();
});

test('resigning finishes a game, and the socket says so', async () => {
  const games = await session.connection.activeGames();
  const game = games.find(g => g.phase === 'playing') as GameSummary;
  const changes: Array<GameSummary> = [];
  const stop = session.connection.watchActiveGames(g => changes.push(g));
  const { records, channel } = watch(game.id);
  await until(() => records[0], 'gamedata');
  channel.resign();
  const done = await until(() => records.find(r => r.phase === 'finished'), 'the result');
  assert.equal(done.result?.reason, 'Resignation');
  await until(() => changes.find(c => c.id === game.id && c.phase === 'finished'), 'active_game finished');
  channel.close();
  stop();
});

test('open challenges: listed, posted, withdrawn and accepted over the seek graph and REST', async () => {
  let listed: ReadonlyArray<OpenChallenge> = [];
  const stop = session.connection.watchOpenChallenges(c => {
    listed = c;
  });
  await until(() => (listed.length > 0 ? listed : undefined), 'the seek graph');
  const before = listed.length;
  const created = await session.connection.createChallenge({
    name: '',
    size: 9,
    rules: 'japanese',
    ranked: true,
    handicap: AUTOMATIC_HANDICAP,
    komi: null,
    creatorColor: 'automatic',
    minRank: 0,
    maxRank: 38,
    time: { system: 'fischer', initialTime: 259_200, increment: 86_400, maxTime: 604_800 },
    pauseOnWeekends: true,
  });
  await until(() => (listed.some(c => c.id === created.challengeId) ? true : undefined), 'my challenge listed');
  await session.connection.withdrawChallenge(created.challengeId);
  await until(() => (listed.length === before ? true : undefined), 'my challenge gone');
  const theirs = listed.find(c => c.creator.id !== session.me.id) as OpenChallenge;
  await session.connection.acceptChallenge(theirs.id);
  await until(() => (listed.some(c => c.id === theirs.id) ? undefined : true), 'the accepted challenge gone');
  const games = await session.connection.activeGames();
  assert.ok(games.some(g => g.id === theirs.gameId));
  stop();
});

test("with OGS's latency, answers take as long as OGS's, and socket messages keep their order", async () => {
  // Varies every wait (never one of the slow ones, which take random() < 0.05).
  let n = 0;
  const slow = await startFakeOgs({ quiet: true, latency: prodLatency(1, () => [0.1, 0.9, 0.5][n++ % 3] ?? 0.5) });
  try {
    const started = Date.now();
    const answer = await fetch(`${slow.url}/api/v1/players/${slow.world.me.id}`);
    assert.equal(answer.status, 200);
    // players/:id is 400 ms on OGS, ±25%.
    assert.ok(Date.now() - started >= 300, `answered in ${Date.now() - started} ms`);

    const socket = new WebSocket(slow.url.replace('http', 'ws'));
    const pongs: Array<number> = [];
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener('error', reject);
      socket.addEventListener('message', event => {
        const [name, data] = JSON.parse(String(event.data)) as [string, { client: number }];
        if (name === 'net/pong') {
          pongs.push(data.client);
        }
        if (pongs.length === 6) {
          resolve();
        }
      });
      socket.addEventListener('open', () => {
        for (let i = 0; i < 6; i++) {
          socket.send(JSON.stringify(['net/ping', { client: i }]));
        }
      });
    });
    socket.close();
    assert.deepEqual(pongs, [0, 1, 2, 3, 4, 5]);
  } finally {
    await slow.close();
  }
});

test('signing in: authorize redirects back with a code, which only the PKCE verifier exchanges', async () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const authorize = (redirect: string) =>
    fetch(
      `${ogs.url}/oauth2/authorize/?${new URLSearchParams({
        response_type: 'code',
        client_id: 'kimyou',
        redirect_uri: redirect,
        scope: 'read write',
        code_challenge: 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
        code_challenge_method: 'S256',
        state: 'xyz',
      }).toString()}`,
      { redirect: 'manual' },
    );
  assert.equal((await authorize('https://evil.example/oauth')).status, 400);

  const answer = await authorize('https://kimyou.kirang.in/oauth');
  assert.equal(answer.status, 302);
  const back = new URL(answer.headers.get('location') ?? '');
  assert.equal(`${back.origin}${back.pathname}`, 'https://kimyou.kirang.in/oauth');
  assert.equal(back.searchParams.get('state'), 'xyz');
  const code = back.searchParams.get('code') ?? '';

  const exchange = (codeVerifier: string) =>
    fetch(`${ogs.url}/oauth2/token/`, {
      method: 'POST',
      body: new URLSearchParams({ grant_type: 'authorization_code', code, code_verifier: codeVerifier, redirect_uri: 'https://kimyou.kirang.in/oauth', client_id: 'kimyou' }),
    });
  // Any attempt spends the code, so a wrong verifier leaves it unusable.
  assert.equal((await exchange('wrong')).status, 400);
  assert.equal((await exchange(verifier)).status, 400);

  const again = new URL((await authorize('https://kimyou.kirang.in/oauth')).headers.get('location') ?? '');
  const tokens = await fetch(`${ogs.url}/oauth2/token/`, {
    method: 'POST',
    body: new URLSearchParams({ grant_type: 'authorization_code', code: again.searchParams.get('code') ?? '', code_verifier: verifier, redirect_uri: 'https://kimyou.kirang.in/oauth', client_id: 'kimyou' }),
  });
  assert.equal(tokens.status, 200);
  assert.match(((await tokens.json()) as { access_token: string }).access_token, /^fake-/);
});

test("joining a game brings its chat log; a message is echoed and answered, each about a move", async () => {
  // The game with hoshimi, which the fake starts with a conversation in (an earlier test may have ended it).
  const game = [...ogs.world.games.values()].find(g => g.white.username === 'hoshimi' && g.chat.length > 0) as FakeGame;
  const lines: Array<ChatMessage> = [];
  const channel = session.connection.openGame(game.id, update => {
    if (update.kind === 'chat') {
      lines.push(update.message);
    }
  });
  await until(() => (lines.length >= 5 ? true : undefined), 'the chat log');
  assert.deepEqual(
    lines.map(l => [l.move, l.name, l.text]),
    [
      [0, 'hoshimi', 'Hi! Have a good game 🙂'],
      [0, 'tester', 'You too, good luck!'],
      [12, 'hoshimi', 'Didn’t expect the 3-3 so early'],
      [13, 'tester', 'Trying something new this month'],
      [38, 'hoshimi', 'Ouch, I missed that cut'],
    ],
  );
  channel.chat('Was move 20 too slow?', 20);
  const echoed = await until(() => lines.find(l => l.text === 'Was move 20 too slow?'), 'the echo');
  assert.deepEqual([echoed.move, echoed.playerId], [20, session.me.id]);
  const answer = await until(() => lines.find(l => l.playerId !== session.me.id && l.time >= echoed.time), "the opponent's answer");
  assert.equal(answer.move, game.moves.length, 'about the latest move');
  channel.close();
});

test("a finished game's SGF is public and named as OGS names it; one in play needs a sign-in", async () => {
  const games = [...ogs.world.games.values()];
  const finished = games.find(g => g.phase === 'finished' && g.size === 9);
  const playing = games.find(g => g.phase === 'play');
  assert.ok(finished && playing);
  const answer = await fetch(`${ogs.url}/api/v1/games/${finished.id}/sgf`);
  assert.equal(answer.status, 200);
  assert.equal(answer.headers.get('content-type'), 'application/x-go-sgf; charset=utf-8');
  const name = `${finished.id}-${finished.moves.length}-${finished.white.username}-${finished.black.username}.sgf`;
  assert.equal(answer.headers.get('content-disposition'), `attachment; filename*=UTF-8''${name}`);
  const sgf = await answer.text();
  assert.match(sgf, /^\(;FF\[4\]CA\[UTF-8\]GM\[1\]/);
  assert.match(sgf, /SZ\[9\]/);
  assert.match(sgf, /RE\[[BW]\+(R|T|\d+\.5)\]/);
  assert.equal(sgf.match(/;[BW]\[/g)?.length, finished.moves.length);

  const refused = await fetch(`${ogs.url}/api/v1/games/${playing.id}/sgf`);
  assert.equal(refused.status, 403);
  assert.equal(await refused.text(), 'Sign in to download SGF of in-progress games');
  const signedIn = await fetch(`${ogs.url}/api/v1/games/${playing.id}/sgf`, { headers: { Authorization: 'Bearer fake-test' } });
  assert.equal(signedIn.status, 200);
  assert.doesNotMatch(await signedIn.text(), /RE\[/);
});

test('the fake answered every call the core made', () => {
  assert.deepEqual(
    ogs.log.filter(line => line.includes('UNMIRRORED')),
    [],
  );
});
