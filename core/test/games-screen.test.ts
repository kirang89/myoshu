import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameSummary } from '../src/game/game-record.ts';
import { avatarAt } from '../src/ogs/connection.ts';
import { listEntries, openGamesScreen } from '../src/screens/games-screen.ts';
import type { GamesView } from '../src/screens/views.ts';
import { fakeServer, ME, openChallenge, recordOf, settle, THEM } from './support/fake-ogs.ts';

function summary(id: number, overrides: Partial<GameSummary> = {}): GameSummary {
  return { id, name: '', size: 19, players: { black: ME, white: THEM }, phase: 'playing', playerToMove: THEM.id, ...overrides };
}

test('games waiting on me come first, then games being scored, then the rest', () => {
  const entries = listEntries([summary(1), summary(2, { phase: 'scoring' }), summary(3, { playerToMove: ME.id })], ME);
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

test("OGS's default name for a game is left out; a name the players chose is kept", () => {
  const entries = listEntries([summary(1, { name: `${ME.name} vs. ${THEM.name}` }), summary(2, { name: 'Friendly Match' })], ME);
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
    games: [],
    waiting: [],
    finished: [],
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
