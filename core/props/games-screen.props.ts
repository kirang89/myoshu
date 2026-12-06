// Properties of the list of my games.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameSummary } from '../src/game/game-record.ts';
import { listEntries } from '../src/screens/games-screen.ts';
import { ME, THEM } from '../test/support/fake-ogs.ts';
import { fc } from './support.ts';

const summary: fc.Arbitrary<GameSummary> = fc.record({
  id: fc.integer({ min: 1, max: 1_000_000 }),
  name: fc.string({ maxLength: 10 }),
  size: fc.constantFrom(9, 13, 19),
  players: fc.boolean().map(meBlack => (meBlack ? { black: ME, white: THEM } : { black: THEM, white: ME })),
  phase: fc.constantFrom('playing' as const, 'scoring' as const, 'finished' as const),
  playerToMove: fc.constantFrom(ME.id, THEM.id, null),
}, { noNullPrototype: true });

const rank = { mine: 0, scoring: 1, theirs: 2 } as const;

test('the list leaves out finished games and keeps the rest, waiting-on-me first', () => {
  fc.assert(
    fc.property(fc.uniqueArray(summary, { selector: g => g.id }), games => {
      const entries = listEntries(games, ME);
      assert.equal(entries.length, games.filter(g => g.phase !== 'finished').length);
      for (const [i, entry] of entries.entries()) {
        const next = entries[i + 1];
        if (next) {
          assert.ok(rank[entry.turn] <= rank[next.turn]);
        }
        assert.equal(entry.opponent, THEM.name);
      }
    }),
  );
});

test('a game is mine to play exactly when it is in play and I am the player to move', () => {
  fc.assert(
    fc.property(summary, game => {
      const [entry] = listEntries([game], ME);
      if (entry) {
        assert.equal(entry.turn === 'mine', game.phase === 'playing' && game.playerToMove === ME.id);
      }
    }),
  );
});
