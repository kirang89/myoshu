import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameSummary } from '../src/game/game-record.ts';
import { avatarAt } from '../src/ogs/connection.ts';
import { listEntries, openGamesScreen, timeLeftText } from '../src/screens/games-screen.ts';
import type { GamesView } from '../src/screens/views.ts';
import { fakeServer, finishedGame, ME, openChallenge, recordOf, settle, THEM } from './support/fake-ogs.ts';

const NOW = Date.UTC(2026, 11, 9, 12);
const HOUR = 3_600_000;

function summary(id: number, overrides: Partial<GameSummary> = {}): GameSummary {
  return {
    id,
    name: '',
    size: 19,
    players: { black: ME, white: THEM },
    phase: 'playing',
    playerToMove: THEM.id,
    moveNumber: 0,
    clockExpiration: null,
    paused: false,
    ...overrides,
  };
}

test('games waiting on me come first, then games being scored, then the rest', () => {
  const entries = listEntries([summary(1), summary(2, { phase: 'scoring' }), summary(3, { playerToMove: ME.id })], ME, NOW);
  assert.deepEqual(
    entries.map(e => [e.gameId, e.turn]),
    [
      [3, 'mine'],
      [2, 'scoring'],
      [1, 'theirs'],
    ],
  );
  assert.equal(entries[0]?.opponent, THEM.name);
});

test('my games are ordered by the time I have left, a paused or unknown clock last', () => {
  const mine = { playerToMove: ME.id };
  const entries = listEntries(
    [
      summary(1, { ...mine, clockExpiration: NOW + 50 * HOUR }),
      summary(2, { ...mine, clockExpiration: NOW + 3 * HOUR }),
      summary(3, { ...mine, clockExpiration: NOW + HOUR, paused: true }),
      summary(4, mine),
      summary(5, { clockExpiration: NOW + HOUR }),
    ],
    ME,
    NOW,
  );
  assert.deepEqual(
    entries.map(e => [e.gameId, e.clock, e.urgent]),
    [
      [2, '3 h left', true],
      [1, '2 days left', false],
      [4, '', false],
      [3, 'Paused', false],
      // Their clock isn't mine to watch.
      [5, '', false],
    ],
  );
});

test('my move stands out with under a day left', () => {
  const entries = listEntries(
    [summary(1, { playerToMove: ME.id, clockExpiration: NOW + 23.9 * HOUR }), summary(2, { playerToMove: ME.id, clockExpiration: NOW + 24 * HOUR })],
    ME,
    NOW,
  );
  assert.deepEqual(
    entries.map(e => [e.gameId, e.urgent]),
    [
      [1, true],
      [2, false],
    ],
  );
});

test('a game carries its move number', () => {
  assert.equal(listEntries([summary(1, { moveNumber: 87 })], ME, NOW)[0]?.moveNumber, 87);
});

test('time left reads roughly, as a correspondence clock needs', () => {
  assert.equal(timeLeftText(-1), 'Out of time');
  assert.equal(timeLeftText(30_000), '1 min left');
  assert.equal(timeLeftText(45 * 60_000), '45 min left');
  assert.equal(timeLeftText(HOUR), '1 h left');
  assert.equal(timeLeftText(23.9 * HOUR), '23 h left');
  assert.equal(timeLeftText(24 * HOUR), '1 day left');
  assert.equal(timeLeftText(71 * HOUR), '2 days left');
});

test('the list says how many finished games there are beyond the few it shows', async () => {
  const finished = Array.from({ length: 5 }, (_, i) => finishedGame(i + 1, NOW, i));
  const server = fakeServer(recordOf([]), { finished });
  const screen = openGamesScreen(server.account);
  let view: GamesView | null = null;
  screen.subscribe(v => {
    view = v;
  });
  await settle();
  assert.equal((view as GamesView | null)?.finished.length, 3);
  assert.equal((view as GamesView | null)?.finishedTotal, 5);
  screen.close();
});

test("OGS's default name for a game is left out; a name the players chose is kept", () => {
  const entries = listEntries([summary(1, { name: `${ME.name} vs. ${THEM.name}` }), summary(2, { name: 'Friendly Match' })], ME, NOW);
  const nameOf = (gameId: number): string | undefined => entries.find(e => e.gameId === gameId)?.name;
  assert.equal(nameOf(1), '');
  assert.equal(nameOf(2), 'Friendly Match');
});

test('the screen loads the games and says when there are none', async () => {
  const empty = fakeServer(recordOf([]));
  const screen = openGamesScreen(empty.account);
  let view: GamesView | null = null;
  screen.subscribe(v => {
    view = v;
  });
  await settle();
  assert.deepEqual(view, {
    loading: false,
    message: 'No active games.',
    offline: '',
    games: [],
    waiting: [],
    finished: [],
    finishedTotal: 0,
    account: { name: ME.name, avatar: null },
  });
  screen.close();
});

test('the account line carries my OGS avatar once signed in', async () => {
  const avatar = 'https://user-uploads.online-go.com/abc-128.png';
  const server = fakeServer(recordOf([]), { avatar });
  const screen = openGamesScreen(server.account);
  const views: Array<GamesView> = [];
  screen.subscribe(v => views.push(v));
  await settle();
  assert.deepEqual(views.at(-1)?.account, { name: ME.name, avatar });
  screen.close();
});

test("an OGS avatar is asked for at the size wanted, whether it's an upload or a Gravatar", () => {
  assert.equal(avatarAt('https://user-uploads.online-go.com/abc-32.png', 128), 'https://user-uploads.online-go.com/abc-128.png');
  assert.equal(
    avatarAt('https://secure.gravatar.com/avatar/abc?s=32&d=retro', 128),
    'https://secure.gravatar.com/avatar/abc?s=128&d=retro',
  );
  assert.equal(avatarAt(undefined, 128), null);
  assert.equal(avatarAt('http://example.com/a-32.png', 128), null);
});

test('my open challenges wait in their own group, and withdrawing one takes it off OGS', async () => {
  const server = fakeServer(recordOf([]), {
    challenges: [openChallenge(1, { creator: ME, minRank: -1000, maxRank: 1000 }), openChallenge(2), openChallenge(3, { creator: ME, ranked: false })],
  });
  const screen = openGamesScreen(server.account);
  let view: GamesView | null = null;
  screen.subscribe(v => {
    view = v;
  });
  await settle();
  const current = (): GamesView => view ?? assert.fail('no view yet');
  const waiting = (): GamesView['waiting'] => current().waiting;
  assert.deepEqual(
    waiting().map(w => [w.challengeId, w.title, w.details]),
    [
      [3, '19×19 · Unranked', '3 days + 1 day · Any rank'],
      [1, '19×19 · Ranked', '3 days + 1 day · Any rank'],
    ],
  );
  assert.equal(current().message, '', 'a waiting challenge is something to show');

  screen.dispatch({ type: 'withdraw', challengeId: 3 });
  assert.deepEqual(
    waiting().map(w => w.challengeId),
    [1],
    'gone at once',
  );
  await settle();
  assert.deepEqual(server.requests, ['withdraw 3']);

  server.refuseNext('Not found.');
  screen.dispatch({ type: 'withdraw', challengeId: 1 });
  await settle();
  assert.deepEqual(
    waiting().map(w => w.challengeId),
    [1],
    'back when OGS refuses',
  );
  assert.equal(current().message, "Couldn't withdraw the challenge. Not found.");
  screen.close();
});
