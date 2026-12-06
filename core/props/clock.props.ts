// Properties of game clocks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { durationText, timeLeft } from '../src/game/clock.ts';
import type { PlayerTime } from '../src/game/clock.ts';
import { fc } from './support.ts';

const seconds = fc.integer({ min: 0, max: 30 * 86_400 });

const playerTime: fc.Arbitrary<PlayerTime> = fc.oneof(
  fc.record({ system: fc.constant('main' as const), seconds }, { noNullPrototype: true }),
  fc.record({ system: fc.constant('per-move' as const), seconds }, { noNullPrototype: true }),
  fc.record({ system: fc.constant('byo-yomi' as const), seconds, periods: fc.integer({ min: 0, max: 10 }), periodSeconds: fc.integer({ min: 1, max: 600 }) }, { noNullPrototype: true }),
  fc.record({ system: fc.constant('canadian' as const), seconds, blockSeconds: fc.integer({ min: 0, max: 3600 }), blockMoves: fc.integer({ min: 1, max: 25 }) }, { noNullPrototype: true }),
);

/** The time as a tuple that can only go down as time passes: main time, then periods, then the period or block in progress. */
function standing(time: PlayerTime): [number, number, number] {
  switch (time.system) {
    case 'byo-yomi':
      return [time.seconds, time.periods, time.periodSeconds];
    case 'canadian':
      return [time.seconds, 0, time.blockSeconds];
    default:
      return [time.seconds, 0, 0];
  }
}

function notAfter(a: [number, number, number], b: [number, number, number]): boolean {
  return a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] <= b[2])));
}

test('time left never goes up as more time passes', () => {
  fc.assert(
    fc.property(playerTime, seconds, seconds, (time, a, b) => {
      const [earlier, later] = a <= b ? [a, b] : [b, a];
      assert.ok(notAfter(standing(timeLeft(time, later)), standing(timeLeft(time, earlier))));
    }),
  );
});

test('time left is never negative, and no time passing changes nothing', () => {
  fc.assert(
    fc.property(playerTime, seconds, (time, elapsed) => {
      assert.ok(standing(timeLeft(time, elapsed)).every(n => n >= 0));
      assert.deepEqual(timeLeft(time, 0), time);
    }),
  );
});

test('a duration reads as m:ss, h mm, or days and hours', () => {
  fc.assert(
    fc.property(seconds, s => {
      assert.match(durationText(s), /^(\d+:\d{2}|\d+h \d{2}m|\d+d \d+h)$/);
    }),
  );
});
