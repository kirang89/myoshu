import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameSummary } from '../src/game/game-record.ts';
import { openGameScreen } from '../src/screens/game-screen.ts';
import { openGamesScreen } from '../src/screens/games-screen.ts';
import { openNewGameScreen } from '../src/screens/new-game-screen.ts';
import { openPastGamesScreen } from '../src/screens/past-games-screen.ts';
import { offlineNote, whenText } from '../src/screens/offline.ts';
import type { GameView, GamesView, NewGameView, PastGamesView } from '../src/screens/views.ts';
import { fakeServer, finishedGame, memoryPlatform, ME, openChallenge, recordOf, settle, THEM } from './support/fake-ogs.ts';

/** 10:42 local time on 9 Dec 2026. */
const NOW = new Date(2026, 11, 9, 10, 42).getTime();

async function settled(): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await settle();
  }
}

function summary(id: number, overrides: Partial<GameSummary> = {}): GameSummary {
  return {
    id,
    name: '',
    size: 19,
    players: { black: ME, white: THEM },
    phase: 'playing',
    playerToMove: ME.id,
    moveNumber: 4,
    clockExpiration: null,
    paused: false,
    ...overrides,
  };
}

function watch<V>(screen: { subscribe(listener: (view: V) => void): () => void }): () => V {
  let view: V | null = null;
  screen.subscribe(v => {
    view = v;
  });
  return () => view ?? assert.fail('no view yet');
}

test('the offline line says when what is shown was saved, and only when it is not live', () => {
  const account = fakeServer(recordOf([])).account;
  assert.equal(offlineNote(account, { live: true, loading: false, savedAt: NOW }, NOW), '');
  assert.equal(offlineNote(account, { live: false, loading: false, savedAt: null }, NOW), '', 'nothing saved: the message says why');
  assert.equal(offlineNote(account, { live: false, loading: true, savedAt: NOW }, NOW), '', 'still asking OGS');
  assert.equal(offlineNote(account, { live: false, loading: false, savedAt: NOW }, NOW), "Can't reach OGS · updated 10:42");
  account.setOnline(false);
  assert.equal(offlineNote(account, { live: true, loading: false, savedAt: NOW }, NOW), 'Offline · updated 10:42');
  assert.equal(whenText(NOW - 2 * 86_400_000, NOW), '7 Dec');
});

test('the games list shows what it last loaded when OGS cannot be reached, and loads again when the network comes back', async () => {
  const platform = memoryPlatform();
  const games = [summary(1)];
  const finished = Array.from({ length: 5 }, (_, i) => finishedGame(i + 10, NOW, i));
  const first = fakeServer(recordOf([]), { platform, games, finished, now: () => NOW });
  const online = openGamesScreen(first.account, { now: () => NOW });
  await settled();
  online.close();

  // The app started again, with no network.
  const later = fakeServer(recordOf([]), { platform, games, finished, reachable: false, now: () => NOW });
  later.account.setOnline(false);
  const screen = openGamesScreen(later.account, { now: () => NOW });
  const view = watch<GamesView>(screen);
  assert.equal(view().loading, false, 'the saved list shows at once');
  assert.deepEqual(
    view().games.map(g => g.gameId),
    [1],
  );
  assert.equal(view().finished.length, 3);
  assert.equal(view().account?.name, ME.name);
  await settled();
  assert.equal(view().message, '', 'no error over a list that is shown');
  assert.match(view().offline, /^Offline · updated \d/);

  later.setReachable(true);
  later.account.setOnline(true);
  await settled();
  assert.equal(view().offline, '');
  screen.close();
});

test('without anything saved, the games list says why it is empty', async () => {
  const server = fakeServer(recordOf([]), { reachable: false });
  const view = watch<GamesView>(openGamesScreen(server.account));
  await settled();
  assert.equal(view().message, "Can't reach OGS. Check the connection.");
  assert.equal(view().offline, '');
});

test('the latest finished games are saved in the background, and open offline', async () => {
  const platform = memoryPlatform();
  const records = [11, 12].map(id => recordOf([{ color: 'black', point: { x: 2, y: 2 } }], { id, phase: 'finished' }));
  const finished = [finishedGame(11, NOW, 0), finishedGame(12, NOW, 1)];
  const first = fakeServer(recordOf([]), { platform, finished, records });
  openGamesScreen(first.account);
  await settled();
  assert.deepEqual(first.recordRequests, [11, 12]);

  // Loading again doesn't fetch them again.
  const again = fakeServer(recordOf([]), { platform, finished, records });
  openGamesScreen(again.account);
  await settled();
  assert.deepEqual(again.recordRequests, []);

  const offline = fakeServer(recordOf([]), { platform, reachable: false });
  offline.account.setOnline(false);
  const view = watch<GameView>(openGameScreen(offline.account, 12, { clockTick: 0 }));
  await settled();
  assert.equal(view().record?.id, 12);
  assert.equal(view().message, '', 'no error over a game that is shown');
  assert.equal(view().offline, '', 'a finished game is all there');
});

test('a game seen before opens offline to be looked through, but not played', async () => {
  const platform = memoryPlatform();
  const record = recordOf([{ color: 'black', point: { x: 4, y: 4 } }, { color: 'white', point: { x: 2, y: 2 } }]);
  const first = fakeServer(record, { platform });
  const live = openGameScreen(first.account, record.id, { clockTick: 0 });
  await settled();
  live.close();

  const later = fakeServer(record, { platform, reachable: false });
  later.account.setOnline(false);
  const screen = openGameScreen(later.account, record.id, { clockTick: 0 });
  const view = watch<GameView>(screen);
  assert.equal(view().record?.moves.length, 2, 'the saved game shows at once');
  assert.deepEqual(view().actions, []);
  assert.equal(view().myColor, 'black');
  await settled();
  assert.match(view().offline, /^Offline · updated /);

  screen.dispatch({ type: 'tap', point: { x: 6, y: 6 } });
  assert.equal(view().board?.preview, null);
  assert.equal(view().message, '', 'the offline line says why; no notice on top');

  screen.dispatch({ type: 'show-move', move: 1 });
  assert.equal(view().navigation?.shown, 1, 'moves can be stepped through');

  // The network back: the game connects, and can be played again.
  later.setReachable(true);
  later.account.setOnline(true);
  await settled();
  assert.equal(view().offline, '');
  assert.notDeepEqual(view().actions, []);
  screen.close();
});

test('going offline in a game takes away its buttons and any previewed stone', async () => {
  const record = recordOf([]);
  const server = fakeServer(record);
  const screen = openGameScreen(server.account, record.id, { clockTick: 0 });
  const view = watch<GameView>(screen);
  await settled();
  screen.dispatch({ type: 'tap', point: { x: 4, y: 4 } });
  assert.notEqual(view().board?.preview, null);
  server.account.setOnline(false);
  assert.equal(view().board?.preview, null);
  assert.deepEqual(view().actions, []);
  screen.dispatch({ type: 'submit' });
  assert.equal(server.record().moves.length, 0);
  screen.close();
});

test('past games show what was loaded before when OGS cannot be reached, without offering more', async () => {
  const platform = memoryPlatform();
  const finished = Array.from({ length: 30 }, (_, i) => finishedGame(i + 1, NOW, i));
  const first = fakeServer(recordOf([]), { platform, finished });
  const online = openPastGamesScreen(first.account, { now: () => NOW });
  await settled();
  online.close();

  const later = fakeServer(recordOf([]), { platform, finished, reachable: false });
  const screen = openPastGamesScreen(later.account, { now: () => NOW });
  const view = watch<PastGamesView>(screen);
  assert.equal(view().loading, false);
  await settled();
  assert.equal(view().months.flatMap(m => m.games).length, 25);
  assert.equal(view().more, false);
  assert.equal(view().message, '');
  assert.match(view().offline, /^Can't reach OGS · updated /);

  later.setReachable(true);
  later.account.setOnline(false);
  later.account.setOnline(true);
  await settled();
  assert.equal(view().offline, '');
  assert.equal(view().more, true);
  screen.close();
});

test('New game shows the challenges it last saw offline, and accepting waits for the network', async () => {
  const platform = memoryPlatform();
  const challenges = [openChallenge(1), openChallenge(2)];
  const first = fakeServer(recordOf([]), { platform, challenges });
  openNewGameScreen(first.account).close();
  await settled();
  const live = openNewGameScreen(first.account);
  await settled();
  live.close();

  const later = fakeServer(recordOf([]), { platform, challenges, reachable: false });
  later.account.setOnline(false);
  const screen = openNewGameScreen(later.account);
  const view = watch<NewGameView>(screen);
  await settled();
  assert.deepEqual(
    view().challenges.map(c => c.challengeId),
    [2, 1],
  );
  assert.match(view().offline, /^Offline · updated /);
  screen.dispatch({ type: 'accept', challengeId: 1 });
  assert.equal(view().message, 'You can accept a challenge once you’re back online.');
  assert.deepEqual(later.created, []);
  screen.close();
});

test('signing out forgets what was saved', async () => {
  const platform = memoryPlatform();
  const server = fakeServer(recordOf([]), { platform, games: [summary(1)] });
  openGamesScreen(server.account);
  await settled();
  assert.notEqual(server.account.lastMe(), null);
  assert.ok(platform.saved.size > 0);

  const signedOut = { ...platform, readToken: () => '' };
  const account = fakeServer(recordOf([]), { platform: signedOut }).account;
  account.reconnect();
  assert.equal(account.lastMe(), null);
  assert.deepEqual([...platform.saved.keys()], []);
});
