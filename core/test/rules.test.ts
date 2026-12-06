import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groupAt, legalityOf, positionOf } from '../src/game/rules.ts';
import { recordOf } from './support/fake-ogs.ts';

test('the position has every stone, and the last one is marked', () => {
  const position = positionOf(recordOf([{ color: 'black', point: { x: 2, y: 2 } }, { color: 'white', point: { x: 6, y: 6 } }]));
  assert.equal(position.stones.length, 2);
  assert.deepEqual(position.lastStone, { x: 6, y: 6 });
});

test('setup stones of one color in a row replay as stones, not as moves that fail', () => {
  const record = recordOf(
    [
      { color: 'black', point: { x: 2, y: 2 } },
      { color: 'black', point: { x: 6, y: 6 } },
      { color: 'white', point: { x: 4, y: 4 } },
    ],
    { setupMoves: 2 },
  );
  const colors = positionOf(record).stones.map(s => s.color);
  assert.equal(colors.filter(c => c === 'black').length, 2);
  assert.equal(colors.filter(c => c === 'white').length, 1);
});

test('a preview shows one more stone for the color to move', () => {
  const position = positionOf(recordOf([]), { x: 4, y: 4 });
  assert.deepEqual(position.stones, [{ x: 4, y: 4, color: 'black' }]);
});

test('legality: an occupied point is refused with a reason', () => {
  const record = recordOf([{ color: 'black', point: { x: 4, y: 4 } }]);
  assert.deepEqual(legalityOf(record, { x: 3, y: 3 }), { legal: true });
  const occupied = legalityOf(record, { x: 4, y: 4 });
  assert.equal(occupied.legal, false);
});

test('a group is every connected stone of one color', () => {
  const record = recordOf([
    { color: 'black', point: { x: 0, y: 0 } },
    { color: 'white', point: { x: 5, y: 5 } },
    { color: 'black', point: { x: 1, y: 0 } },
  ]);
  assert.equal(groupAt(record, { x: 0, y: 0 }).length, 2);
  assert.equal(groupAt(record, { x: 3, y: 3 }).length, 0);
});

test('while scoring, dead stones and territory are worked out', () => {
  const record = recordOf(
    [
      { color: 'black', point: { x: 2, y: 2 } },
      { color: 'white', point: { x: 6, y: 6 } },
      { color: 'black', point: null },
      { color: 'white', point: null },
    ],
    { phase: 'scoring', deadStones: [{ x: 2, y: 2 }] },
  );
  const position = positionOf(record);
  assert.deepEqual(position.deadStones, [{ x: 2, y: 2 }]);
  assert.ok(position.territory.white.length > 0);
});
