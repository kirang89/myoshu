import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameSummary } from '../src/game/game-record.ts';
import { listEntries, openGamesScreen } from '../src/screens/games-screen.ts';
import type { GamesView } from '../src/screens/views.ts';
import { fakeServer, ME, recordOf, settle, THEM } from './support/fake-ogs.ts';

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
  assert.deepEqual(view, { loading: false, message: 'No active games.', games: [] });
  screen.close();
});
