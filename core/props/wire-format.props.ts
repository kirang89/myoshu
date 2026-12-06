// Properties of the translation between OGS's formats and the app's game records.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { positionOf } from '../src/game/rules.ts';
import { decodePoints, encodePoint, encodePoints, recordFromGameData } from '../src/ogs/wire-format.ts';
import type { WireGameData, WireMove } from '../src/ogs/wire-format.ts';
import { boardSize, fc, legalGame, pointOn, sortedStones } from './support.ts';

function gameData(size: number, moves: Array<WireMove>, overrides: Partial<WireGameData> = {}): WireGameData {
  return {
    game_id: 1,
    width: size,
    height: size,
    rules: 'japanese',
    komi: 6.5,
    moves,
    phase: 'play',
    black_player_id: 1,
    white_player_id: 2,
    players: { black: { id: 1, username: 'b' }, white: { id: 2, username: 'w' } },
    ...overrides,
  };
}

test('every point survives encoding and decoding', () => {
  fc.assert(
    fc.property(
      boardSize.chain(size => fc.array(pointOn(size))),
      points => {
        assert.deepEqual(decodePoints(encodePoints(points)), points);
      },
    ),
  );
});

test('decoding skips passes wherever they sit among points', () => {
  fc.assert(
    fc.property(fc.array(fc.option(pointOn(19), { nil: null })), slots => {
      const text = slots.map(slot => (slot ? encodePoint(slot) : '..')).join('');
      assert.deepEqual(
        decodePoints(text),
        slots.filter(slot => slot !== null),
      );
    }),
  );
});

test('a game sent the way OGS sends it comes back as the same position', () => {
  fc.assert(
    fc.property(legalGame, ({ size, moves, game }) => {
      const wire: Array<WireMove> = moves.map(m => (m.point ? [m.point.x, m.point.y, 0] : [-1, -1, 0]));
      const record = recordFromGameData(gameData(size, wire));
      assert.deepEqual(
        record.moves.map(m => m.color),
        moves.map(m => m.color),
      );
      assert.equal(record.nextColor, game.toPlay);
      assert.deepEqual(sortedStones(positionOf(record).stones), sortedStones(game.stones));
    }),
  );
});

test('with free handicap placement, Black places every handicap stone, then turns alternate', () => {
  fc.assert(
    fc.property(fc.integer({ min: 2, max: 9 }), legalGame, (handicap, { size, moves }) => {
      const wire: Array<WireMove> = moves.map(m => (m.point ? [m.point.x, m.point.y, 0] : [-1, -1, 0]));
      const record = recordFromGameData(gameData(size, wire, { rules: 'chinese', handicap, free_handicap_placement: true }));
      const colors = record.moves.map(m => m.color);
      const placed = Math.min(handicap, colors.length);
      assert.ok(colors.slice(0, placed).every(c => c === 'black'));
      // After the last handicap stone, colors alternate starting with White.
      for (const [i, color] of colors.slice(placed).entries()) {
        assert.equal(color, i % 2 === 0 ? 'white' : 'black');
      }
    }),
  );
});

test('a fixed handicap is setup stones for Black, and White moves first', () => {
  fc.assert(
    fc.property(
      fc.uniqueArray(pointOn(19), { minLength: 2, maxLength: 9, selector: p => `${p.x},${p.y}` }),
      stones => {
        const record = recordFromGameData(gameData(19, [], { handicap: stones.length, initial_state: { black: encodePoints(stones), white: '' }, initial_player: 'white' }));
        assert.equal(record.setupMoves, stones.length);
        assert.equal(record.nextColor, 'white');
        assert.deepEqual(sortedStones(positionOf(record).stones), sortedStones(stones.map(p => ({ ...p, color: 'black' }))));
      },
    ),
  );
});
