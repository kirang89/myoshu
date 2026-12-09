// Properties of the list of my games.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { GameSummary } from '../src/game/game-record.ts';
import { listEntries } from '../src/screens/games-screen.ts';
import { ME, THEM } from '../test/support/fake-ogs.ts';
import { fc } from './support.ts';

const NOW = Date.UTC(2026, 11, 9, 12);

const summary: fc.Arbitrary<GameSummary> = fc.record({
  id: fc.integer({ min: 1, max: 1_000_000 }),
  name: fc.string({ maxLength: 10 }),
  size: fc.constantFrom(9, 13, 19),
  players: fc.boolean().map(meBlack => (meBlack ? { black: ME, white: THEM } : { black: THEM, white: ME })),
  phase: fc.constantFrom('playing' as const, 'scoring' as const, 'finished' as const),
  playerToMove: fc.constantFrom(ME.id, THEM.id, null),
  moveNumber: fc.nat({ max: 400 }),
  clockExpiration: fc.option(fc.integer({ min: NOW - 3_600_000, max: NOW + 30 * 86_400_000 }), { nil: null }),
  paused: fc.boolean(),
}, { noNullPrototype: true });

const rank = { mine: 0, scoring: 1, theirs: 2 } as const;


test('the list leaves out finished games and keeps the rest, waiting-on-me first', () => {
  fc.assert(
    fc.property(fc.uniqueArray(summary, { selector: g => g.id }), games => {
      const entries = listEntries(games, ME, NOW);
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
      const [entry] = listEntries([game], ME, NOW);
      if (entry) {
        assert.equal(entry.turn === 'mine', game.phase === 'playing' && game.playerToMove === ME.id);
      }
    }),
  );
});

test('my games run from the least time left to the most, with paused and unknown clocks after', () => {
  fc.assert(
    fc.property(fc.uniqueArray(summary, { selector: g => g.id }), games => {
      const byId = new Map(games.map(g => [g.id, g]));
      const deadline = (id: number): number => {
        const game = byId.get(id);
        return !game || game.paused || game.clockExpiration === null ? Infinity : game.clockExpiration;
      };
      const mine = listEntries(games, ME, NOW).filter(e => e.turn === 'mine');
      for (const [i, entry] of mine.entries()) {
        const next = mine[i + 1];
        if (next) {
          assert.ok(deadline(entry.gameId) <= deadline(next.gameId));
        }
      }
    }),
  );
});

test('only my move shows a clock, and only a running clock with under 24 hours is urgent', () => {
  fc.assert(
    fc.property(summary, game => {
      const [entry] = listEntries([game], ME, NOW);
      if (!entry) {
        return;
      }
      if (entry.turn !== 'mine') {
        assert.equal(entry.clock, '');
      }
      const left = game.clockExpiration === null ? null : game.clockExpiration - NOW;
      assert.equal(entry.urgent, entry.turn === 'mine' && !game.paused && left !== null && left < 24 * 3_600_000);
    }),
  );
});
